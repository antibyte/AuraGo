# WasBas P5b — Part J: WebGL2 sprite batcher

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The modern-dialect graphics canvas draws with WebGL2 and falls back to Canvas2D automatically (P5b-8, Part 0 §17.7). The part delivers:
- `gfx-webgl.js` with `R.createWebGLDevice(canvas)`, which has the same 18 methods and the same semantics as `R.createCanvasDevice`, and `R.createGfxDevice(canvas, mode)` → `{device, kind, canvas}`;
- the runner integration with the init option `?gfx=auto|webgl2|2d` and the `data-gfx` report;
- one rod SwiftShader test that covers both devices;
- the Devices lines in `documentation/wasbas.md`;
- the out-of-repo sprite harness the coordinator uses for the spec §17 sprite number (P5b-9).

**Architecture:**
- **Device (J1).** A classic script that touches no DOM at load time, loaded after `gfx2d.js`.
  - **Context.** `getContext('webgl2', {alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false})`. Any failure, including a shader or framebuffer failure during setup, returns null.
  - **Back buffer.** A persistent RGBA8 renderbuffer of the logical screen size, with `min(4, MAX_SAMPLES)` samples. `present()` uses two `blitFramebuffer` calls with `NEAREST`: first MSAA to a single-sample RGBA8 resolve buffer, then that buffer to the canvas. A multisample resolve straight into the default framebuffer needs identical formats, and an `alpha: false` drawing buffer may be RGB8.
  - **Vertex stream.** One stream of x, y, u, v and a premultiplied RGBA8 colour (20 B per vertex), up to 16,384 quads. A batch ends only when the texture or blend mode changes, or when the stream is full. Alpha (the vertex colour) and the camera (CPU-transformed positions) never split a batch.
  - **Shapes** are triangles with a 1×1 white texture. A shape after a sprite run therefore changes the texture, flushes the run and keeps program order.
    - `rect` outline: four bands that do not overlap.
    - `line`: a quad with butt caps.
    - `ellipse`: a chord polygon, at most 0.25 px from the curve, 8–256 segments.
    - stroked triangle: miter joins.
  - **Text** is a Canvas2D glyph texture (`OffscreenCanvas` or a detached canvas), keyed by (string, size, colour). The cache is LRU with at most 256 textures and 8 M texels.
  - **Blend** (premultiplied source): source-over is `ONE, ONE_MINUS_SRC_ALPHA`; lighter is `ONE, ONE`; multiply is `DST_COLOR, ONE_MINUS_SRC_ALPHA`.
  - **`clear`** drops the pending batch (an opaque full clear hides it) and uses `gl.clear`. It ignores alpha, blend and camera.
  - **Images** are NEAREST textures filled from the `Int32Array` mirror passed to `upload`. The device keeps a reference to the mirror for restores. An upload of the image the pending batch uses flushes that batch first, as with Canvas2D.
  - **`decodeImage`** delegates to a 2D device on a detached canvas, so it reuses the 2D helper unchanged.
  - **Context loss.** `webglcontextlost` calls `preventDefault`. While the context is lost, nothing is drawn. On `webglcontextrestored` the device rebuilds its GL objects and refills every live image from its mirror (WeakRefs). The screen stays black until the next draws.
  - **Texture lifetime.** A texture whose token the program can no longer reach is deleted through `FinalizationRegistry`. A new run drops the last run's images without `FreeImage`, and Canvas2D image canvases are garbage-collected, so without this textures would leak.
- **Runner (J2).** In `boot`, `R.createGfxDevice(canvas, mode)` replaces the `R.createCanvasDevice(canvas)` call, before the pointer listeners are bound.
  - `canvas` becomes `let` and is read back, because a fallback swaps the element. `canvas.dataset.gfx` is set to `webgl2` or `2d`.
  - **Mode channel.** The runner page URL query `?gfx=` is read from `location.search`. This needs no inline script, no server logic and no CSP change. The IDE never sets it, so production is always `auto`.
  - **How the rod test sets it.** The test wraps `HTMLIFrameElement.prototype.src` in the desktop fixture page before the app opens.
  - **`auto` and `webgl2`** behave the same: WebGL2 first, Canvas2D as fallback. A test asks for `webgl2` and asserts the reported kind, so a silent fallback fails.
  - The QB screen does not change.
- **Lists.** `gfx-webgl.js` joins the runner page after `gfx2d.js` and `RUNTIME_FILES`. A grep for `gfx2d.js` at 6489a3310 finds no export or bundle list. It finds only:
  - the runner page and its frozen test;
  - the host registry's `JSFile` column and `js_sync_test.go` (import owners; the device defines no import);
  - `node-host.mjs` and `test-runtime-unit.mjs`;
  - `scripts/wasbas-manual/shot.html`.

  `shot.html` stays unchanged. It is the handbook screenshot harness and a hashed handbook input (`internal/wasbas/manual/run.go:280-322`, `HashedFiles`). It calls `R.createCanvasDevice` itself and reads pictures with `toDataURL`, which a WebGL canvas without `preserveDrawingBuffer` cannot give.
- **Docs.** J2 adds two Devices bullets in § Graphics, input and sound. The Sprite Swarm measurement line (`:153`) and § Performance stay for K3.
- **Batches.** J1 and J2 are batch 11 (§17.10), with J1 first. J2 uses `R.createGfxDevice`. The batch gets one security-agent pass over the runner change.

**Tech Stack:** Vanilla JS classic scripts with WebGL2 and GLSL ES 3.00; ES modules under `scripts/`; Node ≥ 22; Go 1.27.4 with go-rod for the browser test; Git Bash. Nothing is loaded from the network.

**Files:**
- Create `ui/js/wasbas/runtime/gfx-webgl.js`: the WebGL2 device, `R.createWebGLDevice`, `R.createGfxDevice` (J1).
- Modify `scripts/wasbas/node-host.mjs`: `RUNTIME_FILES` gains `gfx-webgl.js` after `gfx2d.js` (J1).
- Modify `scripts/wasbas/test-runtime-unit.mjs`: the fake-GL tests, and the runtime-file pin (J1; CR-J1, CR-J2).
- Modify `scripts/wasbas/test-runner-unit.mjs`: the host-module check skips the device file (J1; CR-J2).
- Modify `ui/js/wasbas/runtime/runner.js`: `boot` picks the device, reads `?gfx=` and sets `data-gfx` (J2).
- Modify `internal/server/wasbas_runner.go`: the runner page loads `gfx-webgl.js` after `gfx2d.js` (J2).
- Modify `internal/server/wasbas_runner_test.go`: the frozen page gains that tag (J2; CR-J3).
- Modify `internal/server/wasbas_app_browser_test.go`: `wbnbPageWith`, a launcher-flag hook (J2; CR-J3).
- Create `internal/server/wasbas_gfx_devices_browser_test.go`: `TestWasBasGfxDevicesBrowser` (J2).
- Modify `documentation/wasbas.md`: two Devices bullets (J2).
- Out of the repo (J2, never committed): `C:/disposable/wasbas/p5b/gfx-bench/serve.mjs`, `index.html`, `bench.js`.
---

## Part 0 change requests

**CR-J1: the fake-GL tests move to `scripts/wasbas/test-runtime-unit.mjs`.** §17.3 J1 and §17.9 J1 put them in `scripts/wasbas/test-runner-unit.mjs`. Evidence:
- `test-runner-unit.mjs` has 1,058 lines against its own `< 1100` budget: `LINE_BUDGET` at `:13`, the check at `:1036-1042`. `scripts/test-wasbas.mjs:16`, `:28` and `:283-288` check it too.
- The fake context and the four §17.9 test points need about 110 lines.
- `test-runtime-unit.mjs` has 716 lines and loads `RUNTIME_FILES` through `loadRuntime()` (`:6`), which `gfx-webgl.js` joins. J1 must edit it anyway (CR-J2).

The tests themselves are exactly the §17.9 J1 set. `test-runner-unit.mjs` keeps only the one-line fix of CR-J2.

**CR-J2: fix what you break in J1.** Adding `gfx-webgl.js` to `RUNTIME_FILES` breaks three checks:
- `test-runtime-unit.mjs:696` pins the `RUNTIME_FILES` list;
- `test-runtime-unit.mjs:699` expects one host module per runtime file;
- `test-runner-unit.mjs:429` does the same.

`gfx-webgl.js` holds a device, not a host module (like `R.createCanvasDevice`), so these checks drop it from the expected module list.

**CR-J3: J2 also modifies two test files.**
- `internal/server/wasbas_runner_test.go`: the frozen page `wasbasFrozenRunnerPage` (`:13`) gains the new script tag. This is fix what you break: `TestWasBasRunnerPageIsFrozen` compares the page byte for byte.
- `internal/server/wasbas_app_browser_test.go`: `wbnbPage` (`:79-146`) becomes a wrapper of the new `wbnbPageWith(t, s, tune func(*launcher.Launcher))`. The new rod test can then drop `--disable-gpu` (`:125`) and add the SwiftShader flags of `ui/webgl_smoke_browser_test.go:15-19` without copying 65 lines of fixture setup. The existing callers (`:199`, and `wasbas_graphics_browser_test.go:168`) are unchanged.

---

### Task J1: WebGL2 device, `R.createGfxDevice`, fake-GL tests

**Files:**
- Create: `ui/js/wasbas/runtime/gfx-webgl.js`.
- Modify: `scripts/wasbas/node-host.mjs` (`RUNTIME_FILES`).
- Test: modify `scripts/wasbas/test-runtime-unit.mjs` and `scripts/wasbas/test-runner-unit.mjs` (CR-J1, CR-J2).

**Minimal tests** (§17.9 J1, in `test-runtime-unit.mjs` per CR-J1):
1. 10,000 sprites of one image and blend mode are one draw, with `SetAlpha` and `Camera` changes between them.
2. A `Rect` between two sprite runs flushes them in program order.
3. `getContext('webgl2')` returning null gives the 2D device with kind `'2d'` on a fresh canvas; mode `2d` never asks for WebGL2.

The `loadRuntime` pin is updated.

- [ ] **Step 1: Write the failing tests**

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
check('loadRuntime loads the runtime files once; each registers its module in load order', () => {
  assert.deepEqual(RUNTIME_FILES, ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js', 'qb-screen.js', 'storage.js']);
  assert.equal(loadRuntime(), R);
  assert.equal(R, globalThis.WasBasRuntime);
  assert.deepEqual(Object.keys(R.modules), RUNTIME_FILES.map((name) => name.slice(0, -3)));
});
```
New:
```js
// --- gfx-webgl.js: the WebGL2 device against a recording fake context (P5b Part 0 §17.7, §17.9 J1) ---

// fakeGLCanvas returns a canvas of a tiny fake document and the drawArrays calls of its WebGL2 context, each with the
// texture bound at that time. The context answers every GL constant with a number of its own, every create* and get*
// call with a fresh object (getParameter with 4), the status queries with success and any other call with nothing.
// With webgl2 false, getContext('webgl2') gives null; getContext('2d') always gives an empty object.
function fakeGLCanvas(webgl2) {
  const draws = [];
  const consts = new Map();
  let bound = null;
  const own = {
    bindTexture(target, texture) {
      bound = texture;
    },
    drawArrays(mode, first, count) {
      draws.push({ texture: bound, count });
    },
    getParameter: () => 4,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
  };
  const gl = new Proxy(own, {
    get(target, name) {
      if (typeof name !== 'string' || name in target) return target[name];
      if (/^[A-Z0-9_]+$/.test(name)) {
        if (!consts.has(name)) consts.set(name, consts.size + 1);
        return consts.get(name);
      }
      return /^(create|get)/.test(name) ? () => ({ name }) : () => {};
    },
  });
  const canvas = {
    ownerDocument: { createElement: () => fakeGLCanvas(false).canvas },
    parentNode: {},
    attributes: [{ name: 'class', value: 'wb-canvas' }],
    attrs: {},
    asked: [],
    replacedBy: null,
    width: 300,
    height: 150,
    setAttribute(name, value) {
      canvas.attrs[name] = value;
    },
    replaceWith(other) {
      canvas.replacedBy = other;
    },
    addEventListener() {},
    getContext(type) {
      canvas.asked.push(type);
      if (type === '2d') return {};
      return type === 'webgl2' && webgl2 ? gl : null;
    },
  };
  return { canvas, draws };
}

// webglWithImage returns a WebGL2 device on a fake canvas, its draw list and an uploaded 8 x 8 image.
function webglWithImage() {
  const { canvas, draws } = fakeGLCanvas(true);
  const dev = R.createWebGLDevice(canvas);
  assert.ok(dev, 'the fake context gives a device');
  const img = dev.newImage(8, 8);
  dev.upload(img, new Int32Array(64).fill(0xff00ff), 8, 8);
  return { dev, draws, img };
}

check('gfx-webgl: 10,000 sprites of one image and blend mode are one draw; SetAlpha and Camera changes do not split it', () => {
  const { dev, draws, img } = webglWithImage();
  for (let i = 0; i < 10000; i++) {
    if (i % 100 === 0) dev.style(i % 200 === 0 ? 0.5 : 1, 0, 1);
    if (i === 5000) dev.camera([2, 0, 0, 2, 10, 10]);
    dev.sprite(img, 0, 0, 8, 8, i % 640, i % 360, i % 90, 1);
  }
  assert.equal(draws.length, 0, 'nothing is drawn before present');
  dev.present();
  assert.deepEqual(draws.map((d) => d.count), [60000]);
});

check('gfx-webgl: a Rect between two sprite runs ends the first run and is drawn between them', () => {
  const { dev, draws, img } = webglWithImage();
  for (let i = 0; i < 3; i++) dev.sprite(img, 0, 0, 8, 8, 10 + i, 10, 0, 1);
  dev.rect(0, 0, 4, 4, 0x00ff00, true);
  dev.sprite(img, 0, 0, 8, 8, 20, 20, 0, 1);
  dev.present();
  assert.deepEqual(draws.map((d) => d.count), [18, 6, 6]);
  assert.ok(draws[0].texture === draws[2].texture && draws[1].texture !== draws[0].texture, 'image, white shape texture, image');
});

check('gfx-webgl: createGfxDevice falls back to the 2D device on a fresh canvas when getContext(webgl2) is null; mode 2d never asks for WebGL2', () => {
  const glCanvas = fakeGLCanvas(true).canvas;
  const webgl = R.createGfxDevice(glCanvas, 'auto');
  assert.ok(webgl.kind === 'webgl2' && webgl.canvas === glCanvas && glCanvas.replacedBy === null, 'WebGL2 keeps the canvas');
  for (const mode of ['auto', 'webgl2']) {
    const { canvas } = fakeGLCanvas(false);
    const got = R.createGfxDevice(canvas, mode);
    assert.equal(got.kind, '2d', mode);
    assert.deepEqual(canvas.asked, ['webgl2'], mode);
    assert.ok(got.canvas !== canvas && canvas.replacedBy === got.canvas, mode + ': a fresh canvas takes its place');
    assert.equal(got.canvas.attrs.class, 'wb-canvas', mode + ': with the same attributes');
    assert.deepEqual(Object.keys(got.device).sort(), Object.keys(webgl.device).sort(), mode + ': the same 18 methods');
  }
  const { canvas } = fakeGLCanvas(false);
  const plain = R.createGfxDevice(canvas, '2d');
  assert.ok(plain.kind === '2d' && plain.canvas === canvas && canvas.replacedBy === null, 'mode 2d keeps the canvas');
  assert.deepEqual(canvas.asked, ['2d']);
  assert.equal(Object.keys(plain.device).length, 18);
});

check('loadRuntime loads the runtime files once; each except the WebGL2 device registers its module in load order', () => {
  assert.deepEqual(RUNTIME_FILES, ['core.js', 'console.js', 'gfx2d.js', 'gfx-webgl.js', 'input.js', 'audio.js', 'qb-screen.js', 'storage.js']);
  assert.equal(loadRuntime(), R);
  assert.equal(R, globalThis.WasBasRuntime);
  // gfx-webgl.js holds a device, not a host module (P5b Part 0 §17.7).
  assert.deepEqual(Object.keys(R.modules), RUNTIME_FILES.filter((name) => name !== 'gfx-webgl.js').map((name) => name.slice(0, -3)));
});
```

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
  assert.deepEqual(Object.keys(R.modules), RUNTIME_FILES.map((name) => name.slice(0, -3)), 'browser files register no host module');
```
New:
```js
  assert.deepEqual(Object.keys(R.modules), RUNTIME_FILES.filter((name) => name !== 'gfx-webgl.js').map((name) => name.slice(0, -3)), 'browser files and the WebGL2 device register no host module');
```

- [ ] **Step 2: Run the tests and see them fail**

```bash
node scripts/wasbas/test-runtime-unit.mjs
```
Expected: exit 1 and four `FAIL` blocks:
- the first two `gfx-webgl:` checks fail with `R.createWebGLDevice is not a function`;
- the third fails with `R.createGfxDevice is not a function`;
- the `loadRuntime` check fails with `Expected values to be strictly deep-equal` (`gfx-webgl.js` is missing from `RUNTIME_FILES`).

The last line is `wasbas runtime unit: 4 of 51 checks failed`.

```bash
node scripts/wasbas/test-runner-unit.mjs
```
Expected: `wasbas runner unit: 31 checks OK`. The filter has no effect yet.

- [ ] **Step 3: Impact of `RUNTIME_FILES`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "RUNTIME_FILES" --direction upstream --repo .
git grep -n "RUNTIME_FILES" -- scripts
```
Expected:
- **Risk.** On HIGH or CRITICAL, stop and report. On UNKNOWN or LOW, go on.
- **The grep lists exactly these users:**
  - `scripts/wasbas/node-host.mjs` (the definition and `loadRuntime`);
  - `scripts/test-wasbas.mjs` (imports and `BUDGET_FILES`, so `gfx-webgl.js` joins the line budget);
  - `scripts/wasbas/test-runtime-unit.mjs` and `scripts/wasbas/test-runner-unit.mjs` (both handled in Step 1).

  Anything else: stop and report.

- [ ] **Step 4: Create the device and add it to `RUNTIME_FILES`**

File: `ui/js/wasbas/runtime/gfx-webgl.js`
```js
// WasBas WebGL2 graphics device (P5b Part 0 §17.7, P5b-8). Classic script loaded after gfx2d.js. It touches no DOM at
// load time, so node-host.mjs loads it with vm and the Node tests drive it with a fake context.
//   - R.createWebGLDevice(canvas) is the WebGL2 twin of R.createCanvasDevice (gfx2d.js): the same 18 methods with the
//     same semantics, or null when the canvas gives no WebGL2 context. It draws into a persistent multisampled back
//     buffer of the screen size; present() resolves it and blits it to the canvas.
//   - Every draw becomes triangles in one vertex stream. A batch ends only when the texture or the blend mode changes
//     or the stream is full, so the sprites of one image are one draw call. Alpha and the camera are applied to the
//     vertices on the CPU and never end a batch. Shapes use a 1x1 white texture, so a shape after a sprite run ends
//     that run and program order holds. Text is a Canvas2D glyph texture per (string, size, colour).
//   - Images are textures filled from the Int32Array mirrors of gfx2d.js, which stay the source of truth. After
//     webglcontextrestored the device rebuilds its GL objects and fills every live image again; the screen is black
//     until the next draws. The texture of an image the program can no longer reach is deleted
//     (FinalizationRegistry): a new run drops the images of the last one without FreeImage.
//   - R.createGfxDevice(canvas, mode) picks the runner's device. Mode '2d' takes Canvas2D; any other mode ('auto',
//     the default, or 'webgl2') tries WebGL2 first. A fallback to Canvas2D puts a fresh canvas with the same
//     attributes in place of canvas, because a canvas asked for a WebGL context cannot give a 2D one. It returns
//     {device, kind: 'webgl2' | '2d', canvas}.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const START_W = 640;
  const START_H = 360;
  const DEG = Math.PI / 180;
  const IDENTITY = [1, 0, 0, 1, 0, 0];
  const CONTEXT = { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false };
  // A vertex is x, y, u, v (float32) and its premultiplied colour (4 bytes, R first): WORDS 32-bit words. The stream
  // holds BATCH_VERTS vertices (16,384 quads); a full stream is drawn and the batch goes on.
  const WORDS = 5;
  const BATCH_VERTS = 6 * 16384;
  const SAMPLES = 4;
  // The glyph cache keeps at most GLYPHS_MAX textures and GLYPH_TEXELS texels; the least recently used go first.
  const GLYPHS_MAX = 256;
  const GLYPH_TEXELS = 8 * 1024 * 1024;
  const GLYPH_PAD = 2;
  // An ellipse is a polygon whose chords lie at most CHORD_ERROR screen pixels inside the curve.
  const CHORD_ERROR = 0.25;
  const SEGMENTS_MIN = 8;
  const SEGMENTS_MAX = 256;
  // Canvas2D's default miter limit: a sharper corner of a stroked triangle moves by half the line width instead.
  const MITER_LIMIT = 10;
  // Shapes sample the middle of the 1x1 white texture.
  const SHAPE_UV = 0.5;

  // Positions are screen pixels (y down); the vertex shader maps them to clip space.
  const VERTEX_SHADER = [
    '#version 300 es',
    'layout(location = 0) in vec2 a_pos;',
    'layout(location = 1) in vec2 a_uv;',
    'layout(location = 2) in vec4 a_color;',
    'uniform vec2 u_size;',
    'centroid out vec2 v_uv;',
    'out vec4 v_color;',
    'void main() {',
    '  v_uv = a_uv;',
    '  v_color = a_color;',
    '  gl_Position = vec4(a_pos.x / u_size.x * 2.0 - 1.0, 1.0 - a_pos.y / u_size.y * 2.0, 0.0, 1.0);',
    '}',
  ].join('\n');

  // Texels are premultiplied; the vertex colour carries the alpha (and the colour of shapes), premultiplied too.
  const FRAGMENT_SHADER = [
    '#version 300 es',
    'precision highp float;',
    'uniform sampler2D u_tex;',
    'centroid in vec2 v_uv;',
    'in vec4 v_color;',
    'out vec4 o_color;',
    'void main() {',
    '  o_color = texture(u_tex, v_uv) * v_color;',
    '}',
  ].join('\n');

  // premul packs colour rgb at alpha a into the premultiplied RGBA bytes of a vertex word (little-endian: R first).
  function premul(rgb, a) {
    const r = Math.round(((rgb >> 16) & 255) * a);
    const g = Math.round(((rgb >> 8) & 255) * a);
    const b = Math.round((rgb & 255) * a);
    return (Math.round(255 * a) << 24) | (b << 16) | (g << 8) | r;
  }

  function css(rgb) {
    return '#' + (0x1000000 | rgb).toString(16).slice(1);
  }

  // segments is the number of chords of an ellipse whose larger radius is r screen pixels.
  function segments(r) {
    if (!(r > 1)) return SEGMENTS_MIN;
    const n = Math.ceil(Math.PI / Math.acos(1 - CHORD_ERROR / r));
    return n < SEGMENTS_MIN ? SEGMENTS_MIN : n > SEGMENTS_MAX ? SEGMENTS_MAX : n;
  }

  function createWebGLDevice(canvas) {
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', CONTEXT);
    } catch (err) {
      gl = null;
    }
    if (!gl) return null;
    const doc = canvas.ownerDocument;
    const stream = new ArrayBuffer(BATCH_VERTS * WORDS * 4);
    const f32 = new Float32Array(stream);
    const u32 = new Uint32Array(stream);
    const bytes = new Uint8Array(stream);
    // live holds a WeakRef per image token for a context restore; glyphs maps a text key to its texture, oldest first.
    const live = new Set();
    const glyphs = new Map();
    const finals = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry(release) : null;
    let w = START_W;
    let h = START_H;
    let alpha = 1;
    let blend = 0;
    let lineWidth = 1;
    let matrix = null;
    let skip = false;
    let tint = premul(0xffffff, 1);
    let lost = false;
    let gpu = null;
    let count = 0;
    let batchTex = null;
    let batchBlend = 0;
    let glBlend = -1;
    let glyphTexels = 0;
    let glyphCanvas = null;
    let decoder = null;
    let scratch = new Uint8Array(0);

    // release deletes the texture of an image token: FreeImage, or the token was collected (FinalizationRegistry).
    function release(held) {
      if (held.ref) live.delete(held.ref);
      if (held.tex) gl.deleteTexture(held.tex);
      held.tex = null;
    }

    // track registers a new image token for context restores and for deletion once it is collected.
    function track(token) {
      if (typeof WeakRef !== 'function') return;
      token.held.ref = new WeakRef(token);
      live.add(token.held.ref);
      if (finals) finals.register(token, token.held, token);
    }

    function texture(filter) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    }

    function shader(type, source) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('gfx-webgl: ' + gl.getShaderInfoLog(s));
      return s;
    }

    // build creates the GL objects: the program, the vertex stream, the white texture of shapes and the back buffer
    // of the current size, cleared to black. It runs at creation and after a context restore, and throws on failure.
    function build() {
      const vs = shader(gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = shader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      const program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('gfx-webgl: ' + gl.getProgramInfoLog(program));
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.useProgram(program);
      gl.uniform1i(gl.getUniformLocation(program, 'u_tex'), 0);
      gl.bindVertexArray(gl.createVertexArray());
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      const stride = WORDS * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, stride, 16);
      gl.activeTexture(gl.TEXTURE0);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.enable(gl.BLEND);
      const white = texture(gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.of(255, 255, 255, 255));
      const samples = Math.max(0, Math.min(SAMPLES, gl.getParameter(gl.MAX_SAMPLES) | 0));
      gpu = {
        size: gl.getUniformLocation(program, 'u_size'),
        white: { held: { tex: white, ref: null }, w: 1, h: 1, pixels: null },
        maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) | 0,
        samples: samples,
        back: gl.createFramebuffer(),
        backBuf: gl.createRenderbuffer(),
        resolve: samples > 0 ? gl.createFramebuffer() : null,
        resolveBuf: samples > 0 ? gl.createRenderbuffer() : null,
      };
      glBlend = -1;
      batchTex = null;
      count = 0;
      allocate();
      if (gpu.resolve) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.resolve);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('gfx-webgl: the resolve buffer is incomplete');
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.back);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('gfx-webgl: the back buffer is incomplete');
    }

    // allocate gives the back buffer (and the resolve buffer) the size w x h, leaves the back buffer bound and clears
    // it to black.
    function allocate() {
      if (gpu.resolve) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, gpu.resolveBuf);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.resolve);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, gpu.resolveBuf);
      }
      gl.bindRenderbuffer(gl.RENDERBUFFER, gpu.backBuf);
      if (gpu.samples > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, gpu.samples, gl.RGBA8, w, h);
      else gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.back);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, gpu.backBuf);
      gl.viewport(0, 0, w, h);
      gl.uniform2f(gpu.size, w, h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    // setBlend applies blend mode 0 (source-over), 1 (lighter) or 2 (multiply) for a premultiplied source. Multiply
    // is exact because the back buffer is opaque.
    function setBlend(mode) {
      if (mode === glBlend) return;
      glBlend = mode;
      if (mode === 1) gl.blendFunc(gl.ONE, gl.ONE);
      else if (mode === 2) gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
      else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    // flush draws the stream with the batch's texture and blend mode.
    function flush() {
      if (count === 0) return;
      gl.bindTexture(gl.TEXTURE_2D, batchTex.held.tex);
      setBlend(batchBlend);
      gl.bufferData(gl.ARRAY_BUFFER, bytes.subarray(0, count * WORDS * 4), gl.STREAM_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      count = 0;
    }

    // begin makes room for need vertices drawn with token's texture in the current blend mode. Another texture or
    // blend mode, or a full stream, draws the batch first. It returns false while the context is lost.
    function begin(token, need) {
      if (lost || !token.held.tex) return false;
      if (count > 0 && (token !== batchTex || blend !== batchBlend || count + need > BATCH_VERTS)) flush();
      batchTex = token;
      batchBlend = blend;
      return true;
    }

    function put(x, y, u, v, col) {
      const i = count * WORDS;
      f32[i] = x;
      f32[i + 1] = y;
      f32[i + 2] = u;
      f32[i + 3] = v;
      u32[i + 4] = col;
      count++;
    }

    // quad puts the screen quad a b c d as the triangles a b c and a c d; a has the texture corner (u0, v0), c (u1, v1).
    function quad(ax, ay, bx, by, cx, cy, dx, dy, u0, v0, u1, v1, col) {
      put(ax, ay, u0, v0, col);
      put(bx, by, u1, v0, col);
      put(cx, cy, u1, v1, col);
      put(ax, ay, u0, v0, col);
      put(cx, cy, u1, v1, col);
      put(dx, dy, u0, v1, col);
    }

    // box puts the world rectangle (x0, y0)-(x1, y1), transformed by m, with the texture corners (u0, v0)-(u1, v1).
    function box(m, x0, y0, x1, y1, u0, v0, u1, v1, col) {
      quad(m[0] * x0 + m[2] * y0 + m[4], m[1] * x0 + m[3] * y0 + m[5], m[0] * x1 + m[2] * y0 + m[4], m[1] * x1 + m[3] * y0 + m[5], m[0] * x1 + m[2] * y1 + m[4], m[1] * x1 + m[3] * y1 + m[5], m[0] * x0 + m[2] * y1 + m[4], m[1] * x0 + m[3] * y1 + m[5], u0, v0, u1, v1, col);
    }

    function fillBox(m, x0, y0, x1, y1, col) {
      box(m, x0, y0, x1, y1, SHAPE_UV, SHAPE_UV, SHAPE_UV, SHAPE_UV, col);
    }

    // tri puts one triangle of world points, transformed by m, in the shape colour col.
    function tri(m, x1, y1, x2, y2, x3, y3, col) {
      put(m[0] * x1 + m[2] * y1 + m[4], m[1] * x1 + m[3] * y1 + m[5], SHAPE_UV, SHAPE_UV, col);
      put(m[0] * x2 + m[2] * y2 + m[4], m[1] * x2 + m[3] * y2 + m[5], SHAPE_UV, SHAPE_UV, col);
      put(m[0] * x3 + m[2] * y3 + m[4], m[1] * x3 + m[3] * y3 + m[5], SHAPE_UV, SHAPE_UV, col);
    }

    // band puts the world quad a b c d as two triangles.
    function band(m, ax, ay, bx, by, cx, cy, dx, dy, col) {
      tri(m, ax, ay, bx, by, cx, cy, col);
      tri(m, ax, ay, cx, cy, dx, dy, col);
    }

    // segment puts a line of width lw from (x1, y1) to (x2, y2) with butt caps, as Canvas2D strokes it; a line of
    // length 0 draws nothing.
    function segment(m, x1, y1, x2, y2, lw, col) {
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (!(len > 0)) return;
      const nx = (-(y2 - y1) / len) * (lw / 2);
      const ny = ((x2 - x1) / len) * (lw / 2);
      band(m, x1 + nx, y1 + ny, x2 + nx, y2 + ny, x2 - nx, y2 - ny, x1 - nx, y1 - ny, col);
    }

    // outline strokes the closed polygon (xs, ys) with miter joins: each corner moves both ways along the bisector of
    // its two edge normals by hw / cos, and each edge becomes the band between the moved corners. A corner sharper
    // than MITER_LIMIT moves by hw. It returns false, drawing nothing, when two neighbouring points coincide.
    function outline(m, xs, ys, hw, col) {
      const n = xs.length;
      const ax = [];
      const ay = [];
      const bx = [];
      const by = [];
      for (let i = 0; i < n; i++) {
        const p = (i + n - 1) % n;
        const q = (i + 1) % n;
        const l0 = Math.hypot(xs[i] - xs[p], ys[i] - ys[p]);
        const l1 = Math.hypot(xs[q] - xs[i], ys[q] - ys[i]);
        if (!(l0 > 0 && l1 > 0)) return false;
        const n1x = -(ys[q] - ys[i]) / l1;
        const n1y = (xs[q] - xs[i]) / l1;
        let mx = -(ys[i] - ys[p]) / l0 + n1x;
        let my = (xs[i] - xs[p]) / l0 + n1y;
        const ml = Math.hypot(mx, my);
        let len = hw;
        if (ml > 1e-9) {
          mx /= ml;
          my /= ml;
          const cos = mx * n1x + my * n1y;
          if (cos * MITER_LIMIT > 1) len = hw / cos;
        } else {
          mx = n1x;
          my = n1y;
        }
        ax.push(xs[i] + mx * len);
        ay.push(ys[i] + my * len);
        bx.push(xs[i] - mx * len);
        by.push(ys[i] - my * len);
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        band(m, ax[i], ay[i], ax[j], ay[j], bx[j], by[j], bx[i], by[i], col);
      }
      return true;
    }

    // shape makes room for a shape of need vertices with the white texture and returns the camera matrix, or null
    // when nothing is drawn (a camera with a non-finite entry, or a lost context).
    function shape(need) {
      if (skip || !begin(gpu.white, need)) return null;
      return matrix || IDENTITY;
    }

    // zoom is the scale of the camera: the square root of its determinant (1 without a camera).
    function zoom() {
      const m = matrix || IDENTITY;
      return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    }

    // store fills token's texture from its mirror: -1 is transparent, any other value opaque RGB. A batch that draws
    // the token is drawn first, so those draws keep the old pixels, as with Canvas2D.
    function store(token) {
      if (token === batchTex) flush();
      if (!token.held.tex) token.held.tex = texture(gl.NEAREST);
      const pixels = token.pixels;
      const n = pixels.length;
      if (scratch.length < n * 4) scratch = new Uint8Array(n * 4);
      for (let i = 0, j = 0; i < n; i++, j += 4) {
        const p = pixels[i];
        if (p < 0) {
          scratch[j] = 0;
          scratch[j + 1] = 0;
          scratch[j + 2] = 0;
          scratch[j + 3] = 0;
        } else {
          scratch[j] = (p >> 16) & 255;
          scratch[j + 1] = (p >> 8) & 255;
          scratch[j + 2] = p & 255;
          scratch[j + 3] = 255;
        }
      }
      gl.bindTexture(gl.TEXTURE_2D, token.held.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, token.w, token.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, scratch.subarray(0, n * 4));
    }

    // trimGlyphs deletes the oldest glyph textures, never keep, while the cache is over GLYPHS_MAX entries or
    // GLYPH_TEXELS texels. A batch that may use one of them is drawn first.
    function trimGlyphs(keep) {
      while (glyphs.size > GLYPHS_MAX || (glyphTexels > GLYPH_TEXELS && glyphs.size > 1)) {
        const oldest = glyphs.keys().next().value;
        const g = glyphs.get(oldest);
        if (g === keep) return;
        flush();
        glyphs.delete(oldest);
        glyphTexels -= g.w * g.h;
        gl.deleteTexture(g.held.tex);
      }
    }

    // glyph returns the texture of text at size px in colour rgb, rendered once with Canvas2D (monospace, baseline
    // top, GLYPH_PAD pixels of margin), or null for text without width.
    function glyph(text, rgb, size) {
      const key = size + ' ' + rgb + ' ' + text;
      const hit = glyphs.get(key);
      if (hit) {
        glyphs.delete(key);
        glyphs.set(key, hit);
        return hit;
      }
      if (!glyphCanvas) glyphCanvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : doc.createElement('canvas');
      const x = glyphCanvas.getContext('2d');
      const font = size + 'px monospace';
      x.font = font;
      const gw = Math.min(Math.ceil(x.measureText(text).width) + 2 * GLYPH_PAD, gpu.maxTex, 2048);
      const gh = Math.min(Math.ceil(size * 1.5) + 2 * GLYPH_PAD, gpu.maxTex);
      if (!(gw > 2 * GLYPH_PAD)) return null;
      glyphCanvas.width = gw;
      glyphCanvas.height = gh;
      x.font = font;
      x.textBaseline = 'top';
      x.fillStyle = css(rgb);
      x.fillText(text, GLYPH_PAD, GLYPH_PAD);
      const g = { held: { tex: texture(gl.LINEAR), ref: null }, w: gw, h: gh, pixels: null };
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, glyphCanvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      glyphs.set(key, g);
      glyphTexels += gw * gh;
      trimGlyphs(g);
      return g;
    }

    try {
      build();
    } catch (err) {
      return null;
    }
    canvas.addEventListener('webglcontextlost', function (event) {
      event.preventDefault();
      lost = true;
      count = 0;
    });
    canvas.addEventListener('webglcontextrestored', function () {
      glyphs.clear();
      glyphTexels = 0;
      try {
        build();
        for (const ref of Array.from(live)) {
          const token = ref.deref();
          if (!token) {
            live.delete(ref);
            continue;
          }
          token.held.tex = null;
          if (token.pixels) store(token);
        }
        lost = false;
      } catch (err) {
        lost = true;
      }
    });

    return {
      now: function () {
        return performance.now();
      },
      // resize sets the back buffer and the canvas to nw x nh and clears to black; batched draws are dropped.
      resize: function (nw, nh) {
        w = nw;
        h = nh;
        count = 0;
        canvas.width = w;
        canvas.height = h;
        if (!lost) allocate();
      },
      style: function (a, b, lw) {
        alpha = a;
        blend = b;
        lineWidth = lw;
        tint = premul(0xffffff, a);
      },
      camera: function (m) {
        matrix = m;
        skip = m !== null && !m.every(Number.isFinite);
      },
      // clear fills the whole back buffer without alpha, blend or camera. It hides every batched draw, so the batch
      // is dropped instead of drawn.
      clear: function (rgb) {
        if (lost) return;
        count = 0;
        gl.clearColor(((rgb >> 16) & 255) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      },
      pset: function (x, y, rgb) {
        const m = shape(6);
        if (m) fillBox(m, x, y, x + 1, y + 1, premul(rgb, alpha));
      },
      line: function (x1, y1, x2, y2, rgb) {
        const m = shape(6);
        if (m) segment(m, x1, y1, x2, y2, lineWidth, premul(rgb, alpha));
      },
      // rect fills, or strokes centred on the edges with square corners (strokeRect's miter joins) in four bands
      // that do not overlap, so a translucent outline has one alpha everywhere.
      rect: function (x, y, rw, rh, rgb, filled) {
        const m = shape(filled ? 6 : 24);
        if (!m) return;
        const col = premul(rgb, alpha);
        const hw = lineWidth / 2;
        if (filled) {
          fillBox(m, x, y, x + rw, y + rh, col);
        } else if (rw <= lineWidth || rh <= lineWidth) {
          fillBox(m, x - hw, y - hw, x + rw + hw, y + rh + hw, col);
        } else {
          fillBox(m, x - hw, y - hw, x + rw + hw, y + hw, col);
          fillBox(m, x - hw, y + rh - hw, x + rw + hw, y + rh + hw, col);
          fillBox(m, x - hw, y + hw, x + hw, y + rh - hw, col);
          fillBox(m, x + rw - hw, y + hw, x + rw + hw, y + rh - hw, col);
        }
      },
      // ellipse fills a fan of chords from the centre, or strokes the ring between the radii minus and plus half the
      // line width.
      ellipse: function (x, y, rx, ry, rgb, filled) {
        const n = segments(Math.max(rx, ry) * zoom());
        const m = shape(filled ? 3 * n : 6 * n);
        if (!m) return;
        const col = premul(rgb, alpha);
        const hw = filled ? 0 : lineWidth / 2;
        const ox = rx + hw;
        const oy = ry + hw;
        const ix = Math.max(0, rx - hw);
        const iy = Math.max(0, ry - hw);
        let px = x + ox;
        let py = y;
        let qx = x + ix;
        let qy = y;
        for (let k = 1; k <= n; k++) {
          const a = (2 * Math.PI * k) / n;
          const cs = Math.cos(a);
          const sn = Math.sin(a);
          const nx = x + ox * cs;
          const ny = y + oy * sn;
          if (filled) {
            tri(m, x, y, px, py, nx, ny, col);
          } else {
            const mx = x + ix * cs;
            const my = y + iy * sn;
            band(m, px, py, nx, ny, mx, my, qx, qy, col);
            qx = mx;
            qy = my;
          }
          px = nx;
          py = ny;
        }
      },
      triangle: function (x1, y1, x2, y2, x3, y3, rgb, filled) {
        const m = shape(filled ? 3 : 18);
        if (!m) return;
        const col = premul(rgb, alpha);
        if (filled) {
          tri(m, x1, y1, x2, y2, x3, y3, col);
        } else if (!outline(m, [x1, x2, x3], [y1, y2, y3], lineWidth / 2, col)) {
          segment(m, x1, y1, x2, y2, lineWidth, col);
          segment(m, x2, y2, x3, y3, lineWidth, col);
          segment(m, x3, y3, x1, y1, lineWidth, col);
        }
      },
      // text draws the glyph texture with its top left GLYPH_PAD pixels before (x, y), under the camera (P3-6).
      text: function (x, y, text, rgb, size) {
        if (skip || lost || !text) return;
        const g = glyph(text, rgb, size);
        if (g && begin(g, 6)) box(matrix || IDENTITY, x - GLYPH_PAD, y - GLYPH_PAD, x - GLYPH_PAD + g.w, y - GLYPH_PAD + g.h, 0, 0, 1, 1, tint);
      },
      newImage: function (iw, ih) {
        const token = { held: { tex: lost ? null : texture(gl.NEAREST), ref: null }, w: iw, h: ih, pixels: null };
        track(token);
        return token;
      },
      // upload keeps the pixel mirror (RGB or -1) for restores and fills the texture: opaque or fully transparent.
      upload: function (token, pixels, iw, ih) {
        token.pixels = pixels;
        token.w = iw;
        token.h = ih;
        if (!lost) store(token);
      },
      drawImage: function (token, x, y) {
        if (skip || !begin(token, 6)) return;
        box(matrix || IDENTITY, x, y, x + token.w, y + token.h, 0, 0, 1, 1, tint);
      },
      // sprite draws the frame (sx, sy, sw, sh) of token centred on (x, y), rotated by angle degrees clockwise and
      // scaled by scale, under the camera: the transform of the 2D device, applied to the four corners.
      sprite: function (token, sx, sy, sw, sh, x, y, angle, scale) {
        if (skip || !(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(angle) && Number.isFinite(scale) && scale > 0)) return;
        if (!begin(token, 6)) return;
        const r = angle * DEG;
        const cs = Math.cos(r) * scale;
        const sn = Math.sin(r) * scale;
        const m = matrix || IDENTITY;
        const a = m[0] * cs + m[2] * sn;
        const b = m[1] * cs + m[3] * sn;
        const c = m[2] * cs - m[0] * sn;
        const d = m[3] * cs - m[1] * sn;
        const e = m[0] * x + m[2] * y + m[4];
        const f = m[1] * x + m[3] * y + m[5];
        const hx = sw / 2;
        const hy = sh / 2;
        quad(e - a * hx - c * hy, f - b * hx - d * hy, e + a * hx - c * hy, f + b * hx - d * hy, e + a * hx + c * hy, f + b * hx + d * hy, e - a * hx + c * hy, f - b * hx + d * hy, sx / token.w, sy / token.h, (sx + sw) / token.w, (sy + sh) / token.h, tint);
      },
      freeImage: function (token) {
        if (token === batchTex) flush();
        if (finals) finals.unregister(token);
        release(token.held);
        token.pixels = null;
      },
      // present draws the batch, resolves the multisampled back buffer and blits it to the canvas.
      present: function () {
        if (lost) return;
        flush();
        if (gpu.resolve) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, gpu.back);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, gpu.resolve);
          gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, gpu.resolve);
        } else {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, gpu.back);
        }
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.back);
      },
      // decodeImage is the 2D device's decoder (header check, createImageBitmap, getImageData) on a detached canvas.
      decodeImage: function (bytes) {
        if (!decoder) decoder = R.createCanvasDevice(doc.createElement('canvas'));
        return decoder.decodeImage(bytes);
      },
    };
  }

  // freshCanvas puts a new canvas with the attributes of canvas (class, hidden, tabindex) in its place.
  function freshCanvas(canvas) {
    const fresh = canvas.ownerDocument.createElement('canvas');
    for (const attr of Array.from(canvas.attributes || [])) fresh.setAttribute(attr.name, attr.value);
    if (canvas.parentNode) canvas.replaceWith(fresh);
    return fresh;
  }

  function createGfxDevice(canvas, mode) {
    let target = canvas;
    if (mode !== '2d') {
      const device = createWebGLDevice(target);
      if (device) return { device: device, kind: 'webgl2', canvas: target };
      target = freshCanvas(target);
    }
    return { device: R.createCanvasDevice(target), kind: '2d', canvas: target };
  }

  R.createWebGLDevice = createWebGLDevice;
  R.createGfxDevice = createGfxDevice;
})();
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
export const RUNTIME_FILES = ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js', 'qb-screen.js', 'storage.js'];
```
New:
```js
export const RUNTIME_FILES = ['core.js', 'console.js', 'gfx2d.js', 'gfx-webgl.js', 'input.js', 'audio.js', 'qb-screen.js', 'storage.js'];
```

- [ ] **Step 5: Run the tests and see them pass**

```bash
node scripts/wasbas/test-runtime-unit.mjs
node scripts/wasbas/test-runner-unit.mjs
```
Expected: `wasbas runtime unit: 51 checks OK` and `wasbas runner unit: 31 checks OK`.

```bash
npm run test:wasbas
```
Expected: exit 0. The last lines are `wasbas: number cross-check … values OK` and `wasbas: <cases> cases, <runs> runs, 27 demos OK`, with the same counts as the batch-10 run. There is no line-budget `FAIL`; `gfx-webgl.js` is now in `BUDGET_FILES` and has about 500 lines.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): WebGL2 sprite batcher device with a Canvas2D fallback (P5b J1)" -- ui/js/wasbas/runtime/gfx-webgl.js scripts/wasbas/node-host.mjs scripts/wasbas/test-runtime-unit.mjs scripts/wasbas/test-runner-unit.mjs
```
Expected:
- detect-changes lists the new file and the three script edits. PARTIAL is expected because other sessions leave dirty files; note it in the report.
- The helper prints the new commit on `main`.

### Task J2: Runner integration, the server script list, the rod test, docs and the sprite harness

**Files:**
- Modify: `ui/js/wasbas/runtime/runner.js` (`boot` and the header comment), `internal/server/wasbas_runner.go` (script list and package comment), `documentation/wasbas.md` (two Devices bullets).
- Test: create `internal/server/wasbas_gfx_devices_browser_test.go`. Modify `internal/server/wasbas_runner_test.go` (frozen page) and `internal/server/wasbas_app_browser_test.go` (`wbnbPageWith`) per CR-J3.
- Out of the repo (never committed, File blocks last): `C:/disposable/wasbas/p5b/gfx-bench/serve.mjs`, `index.html`, `bench.js`.

**Minimal tests** (§17.9 J2): one rod test with SwiftShader, `TestWasBasGfxDevicesBrowser`.
- It runs the P3 smoke program `wbgfxProgram` once with `?gfx=webgl2` and once with `?gfx=2d`.
- Each run must report its kind in `data-gfx` and pass the existing colour counts (at least 100 magenta and 100 green pixels, ±40).
- It is skipped unless `AURAGO_RUN_BROWSER_SMOKE=1`.

`TestWasBasRunnerPageIsFrozen` is updated (fix what you break). The two existing WasBas browser tests are rerun because `boot` changed.

- [ ] **Step 1: Impact of the edited symbols**

```bash
for s in wbnbPage wasbasFrozenRunnerPage boot WasBasRunnerPage; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
git grep -n -e "wbnbPage(" -e "wasbasFrozenRunnerPage" -e "WasBasRunnerPage(" -- internal/server
git grep -n -w "boot" -- ui/js/wasbas/runtime/runner.js
```
Expected:
- **Risk.** On HIGH or CRITICAL for one of these symbols, stop and report. `boot` exists elsewhere in the repo, so an ambiguous or UNKNOWN result is expected for it. UNKNOWN is expected for the others too.
- **The greps must show only these users:**
  - `wbnbPage`: `wasbas_app_browser_test.go:79` (the definition), `:199`, and `wasbas_graphics_browser_test.go:168`;
  - `wasbasFrozenRunnerPage`: `wasbas_runner_test.go:13` and `:64`;
  - `WasBasRunnerPage`: `wasbas_runner.go:30` and `:84`;
  - `boot` in `runner.js`: its definition and the two lines at the end of the file that call it.

  Anything else: stop and report.

- [ ] **Step 2: Write the failing tests**

File: `internal/server/wasbas_gfx_devices_browser_test.go`
```go
package server

import (
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/launcher"
)

// TestWasBasGfxDevicesBrowser is the browser check of the WasBas WebGL2 device (P5b Part 0 §17.7, §17.9 J2). The P3
// smoke program of TestWasBasGraphicsBrowser runs in the real IDE and runner page, once on the WebGL2 device and once
// on the Canvas2D device, in Chrome with SwiftShader WebGL (the flags of ui/webgl_smoke_browser_test.go). The runner
// URL carries the init option ?gfx=<mode>: the fixture page adds it to the IDE's runner frame address before the app
// opens. Each run must name the requested device in data-gfx on the runner canvas, so a silent fallback fails, and
// must show the green box and the magenta sprite with the colour counts of the P3 test. Gated by
// AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasGfxDevicesBrowser -count=1 -timeout 15m
func TestWasBasGfxDevicesBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas graphics device browser test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", "gfxdev")
	for name, data := range map[string][]byte{
		"wasbas.json":     []byte(wbnbManifest),
		"src/main.bas":    []byte(wbgfxProgram),
		"assets/dot.png":  wbgfxDotPNG(t),
		"assets/blip.wav": wbgfxBlipWAV(),
	} {
		file := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, data, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	for _, mode := range []string{"webgl2", "2d"} {
		t.Run(mode, func(t *testing.T) {
			page := wbnbPageWith(t, s, wbgfxSwiftShader)
			// The IDE sets frame.src to the bare runner path; the wrapped setter appends the mode.
			page.MustEval(`(mode)=>{const d=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'src');Object.defineProperty(HTMLIFrameElement.prototype,'src',{configurable:true,enumerable:d.enumerable,get(){return d.get.call(this);},set(v){const s=String(v);d.set.call(this,s==='/api/desktop/wasbas/runner'?s+'?gfx='+mode:s);}});}`, mode)
			page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/gfxdev'})`)
			wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/gfxdev'`)
			before := wbnbState(t, page).Seq
			wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
			wbnbWait(t, page, "the program is running", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.runState==='running'`)

			// The runner names its device on the canvas. The frame has an opaque origin, so rod evaluates inside it.
			frame := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustFrame()
			if kind := frame.MustEval(`()=>document.querySelector('canvas.wb-canvas')?.dataset.gfx||''`).String(); kind != mode {
				t.Fatalf("the runner draws with %q, want %q (runner query %q)\nstate: %s", kind, mode, frame.MustEval(`()=>location.search`).String(), wbnbDump(page))
			}

			// The green box and the magenta sprite are drawn within 10 s.
			var shot wbgfxShot
			for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(250 * time.Millisecond) {
				if st := wbnbState(t, page); st.Seq != before {
					t.Fatalf("the program ended before the screenshot: %+v\nstate: %s", st, wbnbDump(page))
				}
				shot = wbgfxShoot(t, page)
				if shot.Magenta >= 100 && shot.Green >= 100 {
					break
				}
				if time.Now().After(deadline) {
					t.Fatalf("%s: the runner frame shows %d magenta and %d green pixels, want at least 100 of each\nstate: %s", mode, shot.Magenta, shot.Green, wbnbDump(page))
				}
			}
			if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
				t.Fatalf("script errors in the page: %s\nstate: %s", got, wbnbDump(page))
			}
		})
	}
}

// wbgfxSwiftShader turns the WasBas launcher into the SwiftShader WebGL launcher of ui/webgl_smoke_browser_test.go: no
// --disable-gpu, ANGLE on SwiftShader, and the unsafe-SwiftShader opt-in that current Chrome needs.
func wbgfxSwiftShader(l *launcher.Launcher) {
	l.Delete("disable-gpu")
	l.Set("use-angle", "swiftshader")
	l.Set("enable-unsafe-swiftshader")
}
```

Edit: `internal/server/wasbas_app_browser_test.go`
Old:
```go
func wbnbPage(t *testing.T, s *Server) *rod.Page {
	t.Helper()
```
New:
```go
func wbnbPage(t *testing.T, s *Server) *rod.Page {
	t.Helper()
	return wbnbPageWith(t, s, nil)
}

// wbnbPageWith is wbnbPage with a hook that changes the Chrome flags before the launch; nil keeps them.
func wbnbPageWith(t *testing.T, s *Server, tune func(*launcher.Launcher)) *rod.Page {
	t.Helper()
```

Edit: `internal/server/wasbas_app_browser_test.go`
Old:
```go
	l := launcher.New().Context(ctx).Bin(chrome).Headless(true).NoSandbox(true).Set("disable-gpu").Set("disable-dev-shm-usage")
```
New:
```go
	l := launcher.New().Context(ctx).Bin(chrome).Headless(true).NoSandbox(true).Set("disable-gpu").Set("disable-dev-shm-usage")
	if tune != nil {
		tune(l)
	}
```

Edit: `internal/server/wasbas_runner_test.go`
Old:
```go
<script src="ORIGIN/js/wasbas/runtime/gfx2d.js"></script>
```
New:
```go
<script src="ORIGIN/js/wasbas/runtime/gfx2d.js"></script><script src="ORIGIN/js/wasbas/runtime/gfx-webgl.js"></script>
```

- [ ] **Step 3: Run the tests and see them fail**

```bash
go test ./internal/server -run '(?i)(TestWasBasRunnerPageIsFrozen|TestWasBasGfxDevicesBrowser)' -count=1 -v
```
Expected:
- `TestWasBasRunnerPageIsFrozen` fails with a `page:` difference: the served page has no `gfx-webgl.js` tag.
- `TestWasBasGfxDevicesBrowser` is skipped (no `AURAGO_RUN_BROWSER_SMOKE`).
- The package compiles, so `wbnbPageWith` and `wbgfxSwiftShader` are well formed.

```bash
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)(TestWasBasGfxDevicesBrowser)' -count=1 -timeout 15m
```
Expected: FAIL in both subtests, with `the runner draws with "", want "webgl2"` and `the runner draws with "", want "2d"`. The runner sets no `data-gfx` yet. A skip because Chrome is missing is not a result: report it.

- [ ] **Step 4: Plug the device into the runner and the runner page**

Edit: `internal/server/wasbas_runner.go`
Old:
```go
// inline script or style; its ten assets are named in the CSP, which allows 'wasm-unsafe-eval'
```
New:
```go
// inline script or style; its eleven assets are named in the CSP, which allows 'wasm-unsafe-eval'
```

Edit: `internal/server/wasbas_runner.go`
Old:
```go
		`<script src="` + o + `/js/wasbas/runtime/gfx2d.js"></script>` +
```
New:
```go
		`<script src="` + o + `/js/wasbas/runtime/gfx2d.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/gfx-webgl.js"></script>` +
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
// iframe (/api/desktop/wasbas/runner, opaque origin), loaded after core.js, console.js, gfx2d.js, input.js,
// audio.js and screen-view.js.
```
New:
```js
// iframe (/api/desktop/wasbas/runner, opaque origin), loaded after core.js, console.js, gfx2d.js, gfx-webgl.js,
// input.js, audio.js and screen-view.js. P5b: boot draws the graphics canvas with WebGL2 when it can.
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    const canvas = document.createElement('canvas');
```
New:
```js
    let canvas = document.createElement('canvas');
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    const session = createRunnerSession({
      gfxDevice: R.createCanvasDevice(canvas),
```
New:
```js
    // The graphics device (P5b-8): WebGL2, or Canvas2D when the browser gives no WebGL2 context. The runner page URL
    // may ask for one with ?gfx=auto|webgl2|2d (tests do; the IDE never sets it). A fallback puts a fresh canvas in
    // place of this one, so canvas is read back here, before the pointer listeners below are bound. data-gfx names
    // the device that runs.
    const gfx = R.createGfxDevice(canvas, new URLSearchParams(location.search).get('gfx') || 'auto');
    canvas = gfx.canvas;
    canvas.dataset.gfx = gfx.kind;
    const session = createRunnerSession({
      gfxDevice: gfx.device,
```

- [ ] **Step 5: Run the tests and see them pass**

```bash
go test ./internal/server -run '(?i)(TestWasBasRunner|TestWasBasGfxDevicesBrowser)' -count=1
node scripts/wasbas/test-runner-unit.mjs
```
Expected: `ok  aurago/internal/server` (the four `TestWasBasRunner*` tests pass, and the browser test skips) and `wasbas runner unit: 31 checks OK`.

```bash
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)(TestWasBasGfxDevicesBrowser|TestWasBasGraphicsBrowser|TestWasBasAppBrowser)' -count=1 -timeout 15m -v
```
Expected:
- `--- PASS: TestWasBasGfxDevicesBrowser/webgl2`, `--- PASS: TestWasBasGfxDevicesBrowser/2d`, `--- PASS: TestWasBasGraphicsBrowser` and `--- PASS: TestWasBasAppBrowser`, then `ok`.
- The two P3/P2 tests keep `--disable-gpu`, so their runner takes whichever device that Chrome offers. Their checks are unchanged.
- If only the `webgl2` subtest fails with `want "webgl2"`, that Chrome has no SwiftShader WebGL2. Report the runner query and the state; do not weaken the test.

```bash
gofmt -l internal/server/wasbas_gfx_devices_browser_test.go internal/server/wasbas_app_browser_test.go internal/server/wasbas_runner.go internal/server/wasbas_runner_test.go
go vet ./internal/server
```
Expected: both print nothing.

- [ ] **Step 6: Document the device**

Edit: `documentation/wasbas.md`
Old:
```markdown
  - `R.createAudioDevice()` plays up to 32 sound effect voices
```
New:
```markdown
  - `R.createWebGLDevice(canvas)` (`gfx-webgl.js`, P5b) has the same 18 methods and draws with WebGL2 into a multisampled back buffer that `present()` blits to the canvas. Sprites and images are batched per image and blend mode. Alpha and the camera are applied to the vertices, so they never split a batch: 10,000 sprites of one image are one draw call. Shapes become triangles, and text is a Canvas2D glyph texture per string, size and colour. Edges of ellipses, lines, triangles and fractional rectangles are anti-aliased differently from Canvas2D. Images are uploaded from their pixel mirrors, so they come back after a lost and restored WebGL context; the screen is black until the next draws.
  - The runner picks the device with `R.createGfxDevice(canvas, mode)`: WebGL2, or Canvas2D on a fresh canvas when the browser gives no WebGL2 context. The runner page URL may carry `?gfx=auto`, `?gfx=webgl2` or `?gfx=2d`; the IDE never sets it, tests do. The runner canvas names the device that runs in `data-gfx` (`webgl2` or `2d`). The QB screen and the handbook screenshots stay on Canvas2D.
  - `R.createAudioDevice()` plays up to 32 sound effect voices
```

```bash
git grep -n "createGfxDevice" -- documentation/wasbas.md
```
Expected: exactly one line, in § Graphics, input and sound. The Sprite Swarm line and § Performance are unchanged; they are K3's.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): the runner draws with WebGL2 and falls back to Canvas2D (P5b J2)" -- ui/js/wasbas/runtime/runner.js internal/server/wasbas_runner.go internal/server/wasbas_runner_test.go internal/server/wasbas_app_browser_test.go internal/server/wasbas_gfx_devices_browser_test.go documentation/wasbas.md
```
Expected:
- detect-changes lists `boot`, `WasBasRunnerPage`, `wbnbPage` and the new test. PARTIAL is expected; note it.
- The helper prints the new commit on `main`.
- Batch 11 then gets its security-agent pass over the runner change (§17.10).

- [ ] **Step 8: Create the out-of-repo sprite harness and check that it builds**

These files are never committed. The coordinator uses the harness for the spec §17 sprite number (P5b-9).
1. Start `node C:/disposable/wasbas/p5b/gfx-bench/serve.mjs` from the repo root.
2. Open `http://127.0.0.1:8765/?gfx=webgl2` (and `?gfx=2d` for comparison) in a browser with a GPU.
3. The page prints the device, the WebGL renderer, the median frame interval and the median busy time over 300 frames.

A SwiftShader renderer means the numbers are not §17 numbers.

File: `C:/disposable/wasbas/p5b/gfx-bench/serve.mjs`
```js
// WasBas P5b sprite harness server (Part 0 §17.7, P5b-9). Out of the repo. Run from the AuraGo repo root:
//   node C:/disposable/wasbas/p5b/gfx-bench/serve.mjs [--port 8765] [--check]
// It builds internal/wasbas/testdata/bench/sprites.bas for Release into sprites.wasm next to this file, then serves
// this folder and the runtime files of ui/js/wasbas/runtime on 127.0.0.1. Open http://127.0.0.1:<port>/?gfx=webgl2
// (or ?gfx=2d) in a browser with a GPU. --check only builds, checks the files and exits.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.cwd();
const RUNTIME = path.join(ROOT, 'ui', 'js', 'wasbas', 'runtime');
const FILES = ['core.js', 'console.js', 'gfx2d.js', 'gfx-webgl.js', 'input.js', 'audio.js', 'qb-screen.js', 'storage.js', 'screen-view.js', 'runner.js'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm' };

const args = process.argv.slice(2);
const check = args.includes('--check');
const portAt = args.indexOf('--port');
const port = portAt >= 0 ? Number(args[portAt + 1]) : 8765;
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('gfx-bench: --port needs a number from 1 to 65535');
  process.exit(2);
}
for (const name of FILES) {
  if (!existsSync(path.join(RUNTIME, name))) {
    console.error(`gfx-bench: ${name} is missing in ${RUNTIME}; run from the repo root`);
    process.exit(1);
  }
}
const wasm = path.join(HERE, 'sprites.wasm');
const build = spawnSync('go', ['run', './cmd/wasbas-dev', 'build', '--profile', 'release', '-o', wasm, path.join('internal', 'wasbas', 'testdata', 'bench', 'sprites.bas')], { cwd: ROOT, stdio: 'inherit' });
if (build.status !== 0) {
  console.error('gfx-bench: the sprites build failed');
  process.exit(1);
}
if (check) {
  console.log(`gfx-bench: ok (${readFileSync(wasm).length} B wasm)`);
  process.exit(0);
}

// file maps a request path to a file of this folder or of the runtime; anything else is null.
function file(urlPath) {
  if (urlPath === '/' || urlPath === '/index.html') return path.join(HERE, 'index.html');
  if (urlPath === '/bench.js') return path.join(HERE, 'bench.js');
  if (urlPath === '/sprites.wasm') return wasm;
  const prefix = '/js/wasbas/runtime/';
  const name = urlPath.startsWith(prefix) ? urlPath.slice(prefix.length) : '';
  return FILES.includes(name) ? path.join(RUNTIME, name) : null;
}

http
  .createServer((req, res) => {
    const name = req.method === 'GET' ? file(new URL(req.url, 'http://127.0.0.1').pathname) : null;
    if (!name) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(readFileSync(name));
  })
  .listen(port, '127.0.0.1', () => console.log(`gfx-bench: http://127.0.0.1:${port}/?gfx=webgl2 (or ?gfx=2d); Ctrl+C stops`));
```

File: `C:/disposable/wasbas/p5b/gfx-bench/index.html`
```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>WasBas sprite harness</title>
<style>
html, body { margin: 0; background: #101010; color: #e0e0e0; font: 14px monospace; }
#out { padding: 8px; white-space: pre; }
canvas { display: block; width: 640px; image-rendering: pixelated; }
</style>
<script src="/js/wasbas/runtime/core.js"></script>
<script src="/js/wasbas/runtime/console.js"></script>
<script src="/js/wasbas/runtime/gfx2d.js"></script>
<script src="/js/wasbas/runtime/gfx-webgl.js"></script>
<script src="/js/wasbas/runtime/input.js"></script>
<script src="/js/wasbas/runtime/audio.js"></script>
<script src="/js/wasbas/runtime/qb-screen.js"></script>
<script src="/js/wasbas/runtime/storage.js"></script>
<script src="/js/wasbas/runtime/screen-view.js"></script>
<script src="/js/wasbas/runtime/runner.js"></script>
</head>
<body>
<div id="out">gfx-bench: loading</div>
<script src="/bench.js"></script>
</body>
</html>
```

File: `C:/disposable/wasbas/p5b/gfx-bench/bench.js`
```js
// WasBas P5b sprite harness page (Part 0 §17.7, P5b-9). Out of the repo; serve.mjs serves it with the runtime files.
// It runs sprites.wasm (internal/wasbas/testdata/bench/sprites.bas built for Release: 10,000 DrawSprite calls and one
// Flip per frame, 150 frames) through the real runner session on the device that ?gfx= asks for (default webgl2),
// run after run until FRAMES frame intervals are measured, and prints two medians:
//   - frame: the time between two Flips, paced by requestAnimationFrame (16.7 ms is 60 fps on a 60 Hz display);
//   - busy: the CPU time of a frame: wb_main/wb_resume (the program and its 10,000 imports) plus present().
// The result is also in window.gfxBench. SwiftShader numbers are not spec §17 numbers (P5b-9).
(function () {
  'use strict';

  const R = globalThis.WasBasRuntime;
  const FRAMES = 300;
  const RUNS_MAX = 5;
  const out = document.getElementById('out');
  const frameMs = [];
  const busyMs = [];
  let spent = 0;
  let lastFlip = null;

  function show(text) {
    out.textContent = text;
  }

  function median(values) {
    const s = values.slice().sort(function (a, b) {
      return a - b;
    });
    const n = s.length;
    if (n === 0) return NaN;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  }

  // timed wraps fn so that its run time adds to spent.
  function timed(fn) {
    return function () {
      const t0 = performance.now();
      try {
        return fn.apply(this, arguments);
      } finally {
        spent += performance.now() - t0;
      }
    };
  }

  // renderer names the WebGL renderer of this browser, so a SwiftShader run is visible.
  function renderer() {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'no WebGL2';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }

  // The installer runs inside createHost, after gfx2d.js: every Flip records the frame interval and the busy time.
  R.modules.gfxBench = function (host) {
    const flip = host.performers.flip;
    lastFlip = null;
    host.performers.flip = function (now) {
      flip(now);
      if (typeof now !== 'number' || frameMs.length >= FRAMES) return;
      if (lastFlip !== null) {
        frameMs.push(now - lastFlip);
        busyMs.push(spent);
      }
      lastFlip = now;
      spent = 0;
    };
  };

  async function main() {
    const mode = new URLSearchParams(location.search).get('gfx') || 'webgl2';
    const res = await fetch('/sprites.wasm', { cache: 'no-store' });
    if (!res.ok) throw new Error('cannot load /sprites.wasm (HTTP ' + res.status + ')');
    const wasm = await res.arrayBuffer();
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    const gfx = R.createGfxDevice(canvas, mode);
    gfx.device.present = timed(gfx.device.present);
    const channel = new MessageChannel();
    let tickFn = null;
    channel.port1.onmessage = function () {
      const fn = tickFn;
      tickFn = null;
      if (fn) fn();
    };
    let onExit = null;
    const session = R.createRunnerSession({
      post: function (msg) {
        if (msg && msg.type === 'wb:exit' && onExit) onExit(msg);
      },
      view: null,
      now: function () {
        return performance.now();
      },
      localSeconds: function () {
        return 0;
      },
      tick: function (fn) {
        tickFn = fn;
        channel.port2.postMessage(0);
        return function () {
          if (tickFn === fn) tickFn = null;
        };
      },
      frame: function (fn) {
        const id = requestAnimationFrame(fn);
        return function () {
          cancelAnimationFrame(id);
        };
      },
      wait: function (ms, fn) {
        const id = setTimeout(fn, ms);
        return function () {
          clearTimeout(id);
        };
      },
      focus: function () {},
      instantiate: function (bytes, imports) {
        return WebAssembly.instantiate(bytes, imports).then(function (result) {
          const ex = Object.assign({}, result.instance.exports);
          ex.wb_main = timed(ex.wb_main);
          ex.wb_resume = timed(ex.wb_resume);
          return { exports: ex };
        });
      },
      gfxDevice: gfx.device,
      qbDevice: null,
      audioDevice: null,
      gamepads: function () {
        return [];
      },
      showCanvas: function () {},
    });
    for (let run = 1; run <= RUNS_MAX && frameMs.length < FRAMES; run++) {
      show('gfx-bench: device ' + gfx.kind + ', run ' + run + ', ' + frameMs.length + ' of ' + FRAMES + ' frames');
      const ended = new Promise(function (resolve) {
        onExit = resolve;
      });
      session.handle({ type: 'wb:run', runId: 'bench-' + run, wasm: wasm, debugMap: {}, profile: 'release', fuel: 1000000 });
      const msg = await ended;
      if (msg.status !== 'done') throw new Error('run ' + run + ' ended with ' + msg.status + (msg.detail ? ': ' + msg.detail : '') + (msg.error ? ': error ' + msg.error.number : ''));
    }
    const result = { asked: mode, kind: gfx.kind, renderer: renderer(), frames: frameMs.length, frameMs: median(frameMs), busyMs: median(busyMs) };
    window.gfxBench = result;
    show(
      'gfx-bench: device ' + result.kind + ' (asked ' + mode + '), renderer ' + result.renderer + '\n' +
        '10,000 sprites, ' + result.frames + ' frames: frame median ' + result.frameMs.toFixed(2) + ' ms (' + (1000 / result.frameMs).toFixed(1) + ' fps), busy median ' + result.busyMs.toFixed(2) + ' ms'
    );
    document.title = 'gfx-bench done';
  }

  main().catch(function (err) {
    window.gfxBench = { error: String(err && err.message ? err.message : err) };
    show('gfx-bench failed: ' + window.gfxBench.error);
    document.title = 'gfx-bench failed';
  });
})();
```

```bash
node C:/disposable/wasbas/p5b/gfx-bench/serve.mjs --check
```
Expected: the `go run` build of `sprites.bas` for Release succeeds, and the script prints `gfx-bench: ok (<n> B wasm)` and exits 0. Nothing in the repo changes: `git status --short -- ui internal scripts documentation` shows no new entry from this step.

## Self-review

- **Part 0 coverage (§17.7, P5b-8, §17.3 J1/J2, §17.9, §17.10 batch 11).**
  - **Device:** classic script, no DOM at load, the 18 methods (pinned against the 2D device in test 3), null on a failed `getContext` with the exact attributes. `createGfxDevice` returns `{device, kind, canvas}` and replaces the canvas on fallback.
  - **Drawing:** persistent MSAA back buffer; batches per (texture, blend); alpha and camera baked in; shapes as triangles; program order kept by the texture key.
  - **Text:** glyph cache keyed by (string, size, colour).
  - **Present:** `blitFramebuffer` NEAREST, with a resolve buffer in between (Architecture).
  - **Clear and blend:** `clear` ignores alpha, blend and camera; the premultiplied blend table is exact.
  - **Images and context loss:** mirror uploads; `decodeImage` through the 2D device; restore rebuilds GL objects and refills images from the mirrors.
  - **Runner:** device created at the old call, before the listeners; `gfx` option via `?gfx=` (CSP-safe); `data-gfx` report. The QB screen is unchanged.
  - **Lists:** server page and `RUNTIME_FILES`. No export or bundle list exists; `shot.html` is a hashed handbook input and stays.
  - **Rest:** docs device lines; out-of-repo harness with the 300-frame median.
- **Tests:** exactly the §17.9 set (three checks for the four J1 points, CR-J1; one gated rod test with both modes for J2). No pixel-exact GL-versus-2D comparison. Existing tests fixed in the task that breaks them (CR-J2, CR-J3).
- **Placeholders:** none. All code is complete, and the only `<…>` forms are in Expected texts. No backslash-u escapes in JS, and no network assets.
- **Types and names:** `R.createWebGLDevice`, `R.createGfxDevice` and the kinds `'webgl2'`/`'2d'` follow §17.7. The Go additions (`wbnbPageWith`, `wbgfxSwiftShader`, `TestWasBasGfxDevicesBrowser`) collide with no existing name in `internal/server`. Go blocks are gofmt-formatted with tabs.
- **Goldens and commit lines:** no goldens. Each commit line names every repo path its task writes. The harness files are absolute `C:/disposable/…` paths, come last in J2 after the commit, and are in no commit line.
- **Anchors:** `documentation/wasbas.md` is anchored on the `R.createAudioDevice()` bullet in § Graphics, which F1 (Developer CLI) and K3 (§ Performance) leave untouched. Every Old text was checked for exactly one occurrence at 6489a3310.
