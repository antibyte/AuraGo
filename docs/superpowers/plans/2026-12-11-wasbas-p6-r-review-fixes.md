# WasBas P6 — Addendum R: fixes from combined review 1

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the accepted findings 1–8 of `C:/disposable/wasbas/p6/review/review-js-1.md`, following the coordinator's decisions as written. Items 9 and 10 are records only and get no task.
- **R1 (items 1–7, runtime):**
  - a copy keeps its colours when its source is painted later (1);
  - FreeEntity disposes the GPU geometries and materials of the freed subtree (2);
  - a normal END stops looped voices (3);
  - the Rapier world is freed at run end (4);
  - `R.initVendor()` is retried for a `wb_phys` module whose scripts are already loaded (5);
  - real-mode FindChild returns a memoised placeholder instead of 0 (6) and checks the entity cap (7).
- **R2 (item 8, conformance):** `g3d_transforms` prints world coordinates under the label "global".

**Architecture:**
- **Item 1** (`gfx3d-scene.js` `g.copy`). After the clone, real mode walks the **source** subtree and calls `g.matOwner.delete(m)` for every mesh material, arrays included. The shared material then has no owner, so the first `g.materials` write from either side clones it (`gfx3d-scene.js:381`).
- **Item 2** (`gfx3d-scene.js` `g.free`).
  - The traverse collects each object's `geometry` and `material`s.
  - After `forget`, every collected resource that `owned` still holds is disposed, unless it is one of `g.geoCache`'s primitive geometries.
  - Textures and skeletons are never collected.
  - A disposed resource **stays in `owned`**. If a live copy still shares it, three uploads it again at the next draw, and the run-end `R.g3dRender.dispose` frees it again. A second dispose of an unused resource only fires an event that has no listener.
- **Item 3** (`audio.js`, `runner.js`). The device gets `stopLooped()`, which stops every voice whose `src.loop` is true, whatever started it. `finish` calls it on status `done` and keeps `reset()` for every other end.
- **Item 4** (`runner.js` `disposeG3d`). It calls `r.host.phys.sim.dispose()` when the sim exists, before the g3d guard, so a run with physics and no scene is covered too.
- **Item 5** (`runner.js` `start`). The load block also runs for a `wb_phys` module that needs no scripts. It then only awaits `R.initVendor()`. The state `loading` is set only when scripts load.
- **Items 6 and 7** (`gfx3d.js` `find_child`).
  - One path serves both modes. Real mode first looks for the node (`R.g3dAssets.findChild`). Model mode, and real mode when no node matches, registers `g.placeholder(name)` under the entity with kind `'child'`, exactly like the model branch. Both results are memoised under `h + ':' + name.toLowerCase()`.
  - Every new registration calls `g.room(stmt)` first.

**Tech Stack:**
- Classic-script runtime (`ui/js/wasbas/runtime/*.js`) on `WasBasThree` (three 0.186.1).
- Node ≥ 22 for `scripts/wasbas/test-g3d-unit.mjs` and `npm run test:wasbas`.
- Go for `internal/wasbas/conformance`.

**Tasks and batches:** R1, then R2. They share no file, and each has its own commit.

**Files:**
- Modify `ui/js/wasbas/runtime/gfx3d-scene.js` (items 1, 2), `ui/js/wasbas/runtime/gfx3d.js` (items 6, 7), `ui/js/wasbas/runtime/audio.js` (item 3) and `ui/js/wasbas/runtime/runner.js` (items 3, 4, 5).
- Modify `scripts/wasbas/test-g3d-unit.mjs`: the two new checks (R1).
- Modify `internal/wasbas/testdata/conformance/g3d_transforms.bas` and `.out` (R2).
- Not modified: `gfx3d-fx.js` and `physics.js`. The reasons are in the notes below.

**Expected line counts** (`wc -l`; the line budget fails at 1,100):

| File | Before | After |
|---|---|---|
| `ui/js/wasbas/runtime/gfx3d-scene.js` | 480 | 498 |
| `ui/js/wasbas/runtime/gfx3d.js` | 748 | 746 |
| `ui/js/wasbas/runtime/audio.js` | 358 | 363 |
| `ui/js/wasbas/runtime/runner.js` | 918 | 934 |
| `scripts/wasbas/test-g3d-unit.mjs` | 300 (305 with the CR-C7 lines) | 386 (391) |
| `internal/wasbas/testdata/conformance/g3d_transforms.bas` | 59 | 59 |
| `internal/wasbas/testdata/conformance/g3d_transforms.out` | 28 | 28 |

---

## Notes on the decisions (read before executing)

- **Old-text base.** Every `Old:` comes from `D:/dev-scratch/wasbas-p6-dry` at `c880bdb45` (Parts A–D).
  - Since then the worktree gained `dry: E1` (`4a02a44fa`, which only creates `internal/server/wasbas_g3d_browser_test.go`) and the CR-C7 edits. CR-C7 touches `gfx3d-render.js` and adds 5 lines inside the A4 check of `test-g3d-unit.mjs`.
  - Neither touches an `Old:` below. The anchor `// Later tasks add their checks above this line (P6 Part A contract).` is still unique. The g3d unit check count stays 9 before R1, because CR-C7 extends an existing check.
- **Item 2, emitters, point clouds and loaded meshes:**
  - `gfx3d-fx.js:197`, `:391` and `:408` (and `gfx3d-assets.js:193`) hand their geometry and material to `R.g3dRender.own`.
  - `adopt` (`gfx3d-render.js:106-117`) moves them into `g.owned` at the next frame (`:340`) or at run-end dispose (`:392`). A resource whose root lost its handle in the meantime is disposed there instead.
  - So these resources are in `owned` once drawn, and `adopt` frees them if they were freed earlier. No fx-record path is needed.
  - One edge stays as before: a FindChild node freed before its model's first frame is adopted with the model root and is freed at run end.
- **Item 2, ClearWorld.** `clear_world` already calls `R.g3dRender.dispose(g)` after `g.clear()` (`gfx3d.js:255-259`), so `g.clear` needs no change.
- **Item 2, other details:**
  - `forget` already releases a built mesh's geometry and removes it from `owned` (`gfx3d-scene.js:100`). The `owned.has` test then skips it, so nothing is disposed twice.
  - Disposing outside a frame has precedents: `forget`'s release, `g.freeTexture`, `addPoint`'s growth, and `g.flush` from CopyEntity.
- **Item 3:**
  - The only looping source in the runtime is EmitSound's (`audio.js:283`, the only `src.loop =`). `stopLooped` tests `voice.src.loop` on every voice, so any looped voice is covered, including the P5 ones.
  - `scripts/wasbas-manual/shot.html:177-190` passes its own silent audio device without `stopLooped`. `finish` therefore checks `typeof … === 'function'` before calling it, as `audio.js:131` and `:136` do for `stopEntity` and `place`. Without that check, every normal end in that harness would throw inside `finish`.
- **Item 5.** When nothing loads, `setState(r, 'running')` posts nothing, because `r.state` is already `'running'` (`runner.js:276-281`). The existing A3 checks keep their message lists.
- **Item 8, hand computation.** `hub` is at (10, 0, 0), yaw 90°, scale 2.
  - `PositionEntity k, 4, 1, 0, True` stores local (0, 0.5, −3), as the current `.out` shows.
  - World = (10, 0, 0) + 2·R_y(90°)·(0, 0.5, −3) = (10, 0, 0) + 2·(−3, 0.5, 0) = (4, 1, 0).
  - So the new lines are `global x 4000`, `global y 1000`, `global z 0`. This matches the following `detached x 4000`, `detached y 1000`.

## Change requests

None. Every decision 1–8 can be implemented as written. The notes above only record what the code showed:
- emitter and point resources reach `owned` through `adopt`;
- ClearWorld already disposes;
- disposed resources stay in `owned`;
- `shot.html` needs the `typeof` check.

---

### Task R1: Runtime fixes from review 1 (items 1–7)

**Files:**
- Modify: `ui/js/wasbas/runtime/gfx3d-scene.js`
- Modify: `ui/js/wasbas/runtime/gfx3d.js`
- Modify: `ui/js/wasbas/runtime/audio.js`
- Modify: `ui/js/wasbas/runtime/runner.js`
- Modify: `scripts/wasbas/test-g3d-unit.mjs`
- Test: `scripts/wasbas/test-g3d-unit.mjs`, then `npm run test:wasbas`

**Minimal tests:** exactly the two checks the decisions name:
1. copy-repaint, in real mode with vendor three;
2. the looped voice stopped at a normal end. It goes through the runner's `finish` with a fake audio context, and one assertion also shows that a one-shot voice plays out.

Items 2, 4, 5, 6 and 7 get no new test; the existing suites must stay green. `npm run test:wasbas` runs `test-runtime-unit.mjs`, `test-runner-unit.mjs` and `test-g3d-unit.mjs` itself (`scripts/test-wasbas.mjs:350-356`), so they need no separate runs.

**Breaks and fixes:** none expected.
- No existing check calls `find_child`, `copy_entity` or the real-mode `free_entity`. The D2 check frees in model mode, where `g.free` skips the GPU part.
- `test-runner-unit.mjs:834` passes a Proxy device whose missing methods are no-ops. `shot.html` is covered by the `typeof` check.

- [ ] **Step 1: Impact check for the edited symbols**

Run:
```bash
for s in createG3dScene installG3d createAudioDevice createRunnerSession disposeG3d; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected:
- All five are in `ui/js/wasbas/runtime/`.
- `createG3dScene` (holds `g.copy`, `g.free`, `g.materials`), `installG3d` (holds `find_child`) and `createAudioDevice` are reached through `R.*` properties. Those are `R.createG3dScene` from `host.g3dScene`, `R.modules.gfx3d` from `createHost`, and `R.createAudioDevice` from runner.js boot. So UNKNOWN or LOW is likely.
- `createRunnerSession` has callers in `runner.js` (boot), `scripts/wasbas/test-runner-unit.mjs`, `scripts/wasbas/test-g3d-unit.mjs` and `scripts/wasbas-manual/shot.html`.
- `disposeG3d` is called by `finish` and `drop` in `runner.js`.

On HIGH or CRITICAL for any of them, stop and report. On UNKNOWN, confirm with:

Run:
```bash
git grep -n -e "createG3dScene" -e "installG3d" -e "createAudioDevice" -e "disposeG3d" -e "createRunnerSession(" -- ui/js/wasbas scripts
```
Expected: matches only in these files, and nothing else:
- `ui/js/wasbas/runtime/gfx3d-scene.js`, `gfx3d.js`, `audio.js`, `runner.js`;
- `scripts/wasbas/test-g3d-unit.mjs`, `scripts/wasbas/test-runner-unit.mjs`;
- `scripts/wasbas-manual/shot.html`.

- [ ] **Step 2: Write the two failing checks**

Edit: `scripts/wasbas/test-g3d-unit.mjs`
Old:
```js
// Later tasks add their checks above this line (P6 Part A contract).
```
New:
```js
// --- review 1: CopyEntity materials, looped voices at a normal end ---

check('real 3D: a copy keeps its colour when its source is painted later (review 1)', () => {
  loadReal3d(['gfx3d-scene.js', 'gfx3d.js']);
  const host = R.createHost({ g3dModel: false });
  const g3d = host.imports.wb_g3d;
  // hex is the colour of the entity's first mesh material as six hex digits.
  const hex = (h) => {
    let mesh = null;
    host.g3d.entities.get(h).obj.traverse((o) => {
      if (!mesh && o.isMesh) mesh = o;
    });
    return mesh.material.color.getHexString();
  };
  const source = g3d.create_cube(0);
  g3d.entity_color(source, 0xff0000, 0);
  const copy = g3d.copy_entity(source, 0);
  g3d.entity_color(source, 0x0000ff, 0);
  assert.equal(hex(source), '0000ff', 'the source turns blue');
  assert.equal(hex(copy), 'ff0000', 'the copy stays red, got ' + hex(copy));
});

check('runner: a normal end stops the looped EmitSound voice and lets the one-shot voice play out (review 1)', async () => {
  loadReal3d(['gfx3d-scene.js', 'gfx3d.js']);
  // A fake Web Audio context that keeps its buffer sources; stop() marks a source stopped.
  const sources = [];
  const node = (fields) => Object.assign({ connect() {} }, fields);
  class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.destination = node({});
    }
    createGain() {
      return node({ gain: { value: 0 } });
    }
    createPanner() {
      return node({ positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 } });
    }
    createBufferSource() {
      const src = node({ playbackRate: { value: 0 }, loop: false, stopped: false, start() {} });
      src.stop = () => {
        src.stopped = true;
      };
      sources.push(src);
      return src;
    }
  }
  const saved = globalThis.AudioContext;
  globalThis.AudioContext = FakeAudioContext;
  let audioDevice;
  try {
    audioDevice = R.createAudioDevice();
  } finally {
    if (saved === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = saved;
  }
  // The program makes a cube, emits a looped and a one-shot voice from it, and returns 0: a normal end.
  let host = null;
  const env = sessionEnv({
    audioDevice,
    instantiate: async (bytes, imports) => ({
      exports: {
        memory: new WebAssembly.Memory({ initial: 1 }),
        wb_set_fuel() {},
        wb_main() {
          const box = imports.wb_g3d.create_cube(1);
          const snd = host.snd.addSound({});
          imports.wb_snd.emit_sound(snd, box, 1, 1, -1, 1);
          imports.wb_snd.emit_sound(snd, box, 1, 1, 0, 1);
          return 0;
        },
        wb_resume: () => 0,
      },
    }),
  });
  const createHost = R.createHost;
  R.createHost = (opts) => (host = createHost(opts));
  try {
    await R.createRunnerSession(env).handle(runMessage('v1', wasmImporting([['wb', 'print_str']])));
  } finally {
    R.createHost = createHost;
  }
  assert.equal(env.posted.at(-1).status, 'done', 'a normal end');
  assert.deepEqual(sources.map((s) => [s.loop, s.stopped]), [[true, true], [false, false]], 'the looped voice stops at the end; the one-shot voice plays out');
});

// Later tasks add their checks above this line (P6 Part A contract).
```

- [ ] **Step 3: Run the checks and watch both fail**

Run:
```bash
node scripts/wasbas/test-g3d-unit.mjs
```
Expected: exit 1, with exactly these failures, in this order:
```
FAIL real 3D: a copy keeps its colour when its source is painted later (review 1)
  the copy stays red, got 0000ff
FAIL runner: a normal end stops the looped EmitSound voice and lets the one-shot voice play out (review 1)
  the looped voice stops at the end; the one-shot voice plays out
g3d unit: 2 of 11 checks failed
```
- The source still owns the shared material, so the blue write lands in place.
- `finish` skips the audio device on `done`, so the looped source is never stopped. In the runner check, `wb:exit` already has status `done`.
- Every other check passes. Any other failure existed before this task: stop and report it.

- [ ] **Step 4: Implement items 1–7**

Edit: `ui/js/wasbas/runtime/gfx3d-scene.js` (item 2)
Old:
```js
    // free removes rec's subtree from the scene and frees every handle in it (FreeEntity, §5.1).
    g.free = function (rec) {
      const handles = [];
      rec.obj.traverse(function (o) {
        const h = g.handleOf.get(o);
        if (h !== undefined) handles.push(h);
      });
      rec.obj.removeFromParent();
      for (const h of handles) forget(h);
    };
```
New:
```js
    // free removes rec's subtree from the scene and frees every handle in it (FreeEntity, §5.1). In real mode it also
    // disposes the subtree's geometries and materials that owned holds, except geoCache's shared primitive geometries;
    // textures stay, because an image may be shared. A disposed resource stays in owned: a live copy that still shares
    // it is uploaded again at its next draw, and the run end disposes it once more. Loaded meshes, emitters and point
    // clouds join owned at their first frame (R.g3dRender.own); one freed before that is freed by that frame instead.
    g.free = function (rec) {
      const handles = [];
      const gpu = new Set();
      rec.obj.traverse(function (o) {
        const h = g.handleOf.get(o);
        if (h !== undefined) handles.push(h);
        if (model) return;
        if (o.geometry) gpu.add(o.geometry);
        if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) gpu.add(m);
      });
      rec.obj.removeFromParent();
      for (const h of handles) forget(h);
      if (gpu.size === 0) return;
      const primitives = new Set(g.geoCache.values());
      for (const res of gpu) if (owned.has(res) && !primitives.has(res)) res.dispose();
    };
```

Edit: `ui/js/wasbas/runtime/gfx3d-scene.js` (item 1)
Old:
```js
    // copy clones rec's object for CopyEntity: children come along without handles, materials stay shared
    // until their first write, and a built mesh gets its own geometry.
    g.copy = function (rec) {
      if (rec.kind === 'built' && !model) g.flush();
      const obj = rec.obj.clone();
      if (rec.kind === 'built' && !model) {
        obj.geometry = obj.geometry.clone();
        owned.add(obj.geometry);
      }
      return obj;
    };

    // materials calls fn(material) for every mesh material in rec's subtree. A material that another mesh
    // owns is copied first, so a copy never repaints its source (§5.1). Model mode keeps no materials.
```
New:
```js
    // copy clones rec's object for CopyEntity: children come along without handles, and a built mesh gets its own
    // geometry. The materials stay shared until their first write: the source gives up owning them, so that write,
    // from either side, copies the material first, and neither the copy nor the source shows the other's paint (§5.1).
    g.copy = function (rec) {
      if (rec.kind === 'built' && !model) g.flush();
      const obj = rec.obj.clone();
      if (model) return obj;
      if (rec.kind === 'built') {
        obj.geometry = obj.geometry.clone();
        owned.add(obj.geometry);
      }
      rec.obj.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) g.matOwner.delete(m);
      });
      return obj;
    };

    // materials calls fn(material) for every mesh material in rec's subtree. A material the mesh does not own (a
    // loaded one, or one that CopyEntity left shared) is copied first, so a copy and its source never repaint each
    // other (§5.1). Model mode keeps no materials.
```

Edit: `ui/js/wasbas/runtime/gfx3d.js` (items 6 and 7)
Old:
```js
    def('find_child', 'ist', function (h, name, stmt) {
      const g = scene();
      const rec = entity(h, stmt);
      const key = h + ':' + name.toLowerCase();
      const known = g.memo.get(key);
      if (known !== undefined && g.entities.has(known)) return known;
      let child;
      if (g.model) {
        child = g.register('child', g.placeholder(name), rec.obj);
      } else {
        const obj = R.g3dAssets.findChild(rec, name);
        if (!obj) return 0;
        const had = g.handleOf.get(obj);
        if (had !== undefined) {
          g.memo.set(key, had);
          return had;
        }
        child = g.register('child', obj, null);
      }
      g.memo.set(key, child.h);
      return child.h;
    });
```
New:
```js
    // FindChild (row 128): the node below h whose name matches, ignoring case, else an empty placeholder child under
    // h that a program can still move, so the result is never 0; model mode always makes the placeholder. Results are
    // memoised per (entity, lower-case name), and a new handle needs room under the entity cap.
    def('find_child', 'ist', function (h, name, stmt) {
      const g = scene();
      const rec = entity(h, stmt);
      const key = h + ':' + name.toLowerCase();
      const known = g.memo.get(key);
      if (known !== undefined && g.entities.has(known)) return known;
      const obj = g.model ? null : R.g3dAssets.findChild(rec, name);
      const had = obj ? g.handleOf.get(obj) : undefined;
      if (had !== undefined) {
        g.memo.set(key, had);
        return had;
      }
      g.room(stmt);
      const child = obj ? g.register('child', obj, null) : g.register('child', g.placeholder(name), rec.obj);
      g.memo.set(key, child.h);
      return child.h;
    });
```

Edit: `ui/js/wasbas/runtime/audio.js` (item 3, device header)
Old:
```js
  // reset() stops every voice and tone. Browser only: Node never calls it.
```
New:
```js
  // reset() stops every voice and tone, stopLooped() only the looping voices. Browser only: Node never calls it.
```

Edit: `ui/js/wasbas/runtime/audio.js` (item 3, `stopLooped`)
Old:
```js
      stopEntity: function (h) {
        for (const voice of voices.slice()) if (voice.entity === h && voice.src.loop) stopVoice(voice);
      },
```
New:
```js
      stopEntity: function (h) {
        for (const voice of voices.slice()) if (voice.entity === h && voice.src.loop) stopVoice(voice);
      },
      // stopLooped stops every voice whose source loops, whatever started it; the runner calls it when a run ends
      // normally, so a looped EmitSound does not outlive its program while one-shot voices and tones play out.
      stopLooped: function () {
        for (const voice of voices.slice()) if (voice.src.loop) stopVoice(voice);
      },
```

Edit: `ui/js/wasbas/runtime/runner.js` (item 3, `finish` comment)
Old:
```js
    // finish ends a run with wb:exit. Any end except done also silences the run's sounds and queued tones. A run that
    // ends while its on-demand scripts load has no host yet (P6 Part 0 §4.3) and only says wb:exit.
```
New:
```js
    // finish ends a run with wb:exit. Any end except done also silences the run's sounds and queued tones; done stops
    // only the looping voices, so one-shot sounds and tones play out. A run that ends while its on-demand scripts load
    // has no host yet (P6 Part 0 §4.3) and only says wb:exit.
```

Edit: `ui/js/wasbas/runtime/runner.js` (item 3, `finish` call)
Old:
```js
      if (info.status !== 'done' && env.audioDevice) env.audioDevice.reset();
```
New:
```js
      if (env.audioDevice) {
        if (info.status !== 'done') env.audioDevice.reset();
        else if (typeof env.audioDevice.stopLooped === 'function') env.audioDevice.stopLooped();
      }
```

Edit: `ui/js/wasbas/runtime/runner.js` (item 4)
Old:
```js
    // disposeG3d frees the GPU resources of the run's real 3D scene (P6 Part 0 §7.2) when the run ends and when a new
    // run drops it. A failure here never keeps the run from ending.
    function disposeG3d(r) {
      const g = r.host ? r.host.g3d : null;
```
New:
```js
    // disposeG3d frees the run's Rapier world (P6 Part D, change request D2) and the GPU resources of its real 3D scene
    // (P6 Part 0 §7.2) when the run ends and when a new run drops it. A run can have a world without a scene, and a
    // disposed world ignores a second dispose. A failure here never keeps the run from ending.
    function disposeG3d(r) {
      const phys = r.host ? r.host.phys : null;
      if (phys && phys.sim) {
        try {
          phys.sim.dispose();
        } catch (err) {
          console.warn('wasbas: freeing the physics world failed', err);
        }
      }
      const g = r.host ? r.host.g3d : null;
```

Edit: `ui/js/wasbas/runtime/runner.js` (item 5)
Old:
```js
      const need = R.scriptsFor(R.importModules(msg.wasm) || [], true);
      if (need.length > 0) {
        setState(r, 'loading');
        let failed = '';
        try {
          await loadScripts(need);
          await R.initVendor();
```
New:
```js
      // A wb_phys module whose scripts an earlier run loaded still awaits R.initVendor, so a Rapier init that failed
      // then is tried again; only a load shows the state loading.
      const modules = R.importModules(msg.wasm) || [];
      const need = R.scriptsFor(modules, true);
      if (need.length > 0 || modules.indexOf('wb_phys') >= 0) {
        if (need.length > 0) setState(r, 'loading');
        let failed = '';
        try {
          if (need.length > 0) await loadScripts(need);
          await R.initVendor();
```

- [ ] **Step 5: Run the checks and the suite, and watch them pass**

Run:
```bash
for f in gfx3d-scene gfx3d audio runner; do node --check ui/js/wasbas/runtime/$f.js || exit 1; done; node scripts/wasbas/test-g3d-unit.mjs && npm run test:wasbas
```
Expected:
- `node --check` prints nothing.
- The unit run prints `g3d unit: 11 checks OK`.
- `npm run test:wasbas` exits 0. Among its lines are:
  - `wasbas runtime unit: N checks OK`, `wasbas runner unit: N checks OK`, `g3d unit: 11 checks OK`;
  - `wasbas: physics drop settled at frame N, both runs identical`;
  - `wasbas: N cases, N runs, N demos OK`.
- The line budget passes, with the counts from the table above.
- If a runner or runtime unit check fails, stop and report it. Do not change the existing checks.

- [ ] **Step 6: Commit**

Run:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "fix(wasbas): P6 review 1 runtime fixes (copy paint, FreeEntity GPU, looped voices, Rapier, FindChild)" -- ui/js/wasbas/runtime/gfx3d-scene.js ui/js/wasbas/runtime/gfx3d.js ui/js/wasbas/runtime/audio.js ui/js/wasbas/runtime/runner.js scripts/wasbas/test-g3d-unit.mjs
```
Expected:
- detect-changes reports PARTIAL because of foreign dirty files. Note it in the report: `partial` is not a clean check.
- The commit names five paths.

### Task R2: `g3d_transforms` reads the global position (item 8)

**Files:**
- Modify: `internal/wasbas/testdata/conformance/g3d_transforms.bas`
- Modify: `internal/wasbas/testdata/conformance/g3d_transforms.out`
- Test: Go `TestConformance` for this case; `npm run test:wasbas` (Node runs every conformance case)

**Minimal tests:** the one case, in Go and in Node. No impact step: R2 edits test data only, no symbol.

- [ ] **Step 1: Edit the program and its expected output**

Edit: `internal/wasbas/testdata/conformance/g3d_transforms.bas`
Old:
```basic
P "global x", EntityX(k)
P "global y", EntityY(k)
P "global z", EntityZ(k)
```
New:
```basic
P "global x", EntityX(k, True)
P "global y", EntityY(k, True)
P "global z", EntityZ(k, True)
```

Edit: `internal/wasbas/testdata/conformance/g3d_transforms.out`
Old:
```
global x 0
global y 500
global z -3000
```
New:
```
global x 4000
global y 1000
global z 0
```

- [ ] **Step 2: Run Go and Node**

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/conformance -run '^TestConformance$/^cases$/^g3d_transforms$' -count=1 -v
npm run test:wasbas
```
Expected:
- **Go.** The run shows exactly one `--- PASS: TestConformance/cases/g3d_transforms` line, no `FAIL` line, and ends with `ok  	aurago/internal/wasbas/conformance`.
  - The subtest path is `TestConformance` → `cases` → the case name (`internal/wasbas/conformance/run_test.go:60-84`).
  - Count that PASS line as the evidence.
- **Node.** `npm run test:wasbas` exits 0 with `wasbas: N cases, N runs, N demos OK`. Every case runs for every profile there.
- **Disagreement.** If Go, Node or both print other values for the three `global` lines, stop and report both outputs. Never fit the `.out` to the code. The hand-computed world position is (4, 1, 0); see the notes.

- [ ] **Step 3: Commit**

Run:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): g3d_transforms prints world coordinates under the global label" -- internal/wasbas/testdata/conformance/g3d_transforms.bas internal/wasbas/testdata/conformance/g3d_transforms.out
```
Expected:
- detect-changes reports PARTIAL because of foreign dirty files. Note it in the report.
- The commit names two paths.

### Task R3: FindChild docs follow decision 6 ("never 0")

**Files:**
- Modify: `internal/wasbas/builtins/g3d.go` (218 lines, stays 218)
- Modify: `internal/wasbas/host/registry.go` (522 lines, stays 522)
- Modify: `internal/wasbas/host/g3d.go` (635 → 638 lines)
- Modify: `internal/wasbas/prelude/g3d.bas` (282 → 280 lines)
- Regenerate: the `ui/wasbas-manual/` text outputs that `--html-only` rewrites (at least `build.json`)
- Test: Go packages builtins, host, prelude, sema, reference; the conformance case `g3d_classes`; the whole manual package after the rebuild

**Old texts:** read byte for byte from `D:/dev-scratch/wasbas-p6-dry`. The head moved from `b11d9890a` to G1 `9d58cbaee` while this task was being written. All four regions are the same at both heads.

**Minimal tests:** no new test. The only test that notices the change is `TestFresh`. It fails until the handbook text outputs are rebuilt, because `manual.SourceHash` hashes `manualdata.ReferenceJSON()` = `reference.JSON("en")`, and that includes every builtin's DocEN. The other runs prove that nothing else pins the texts. The one conformance case is the only program that runs `Entity.Child`.

**Pin check (done while planning):**
- `builtins_test.go` checks only these:
  - DocEN is not empty (`:115`);
  - DocDE is not empty for P6 imports (`:403`);
  - the exact CLS doc (`:359`);
  - the name `FindChild` in the P6 order list (`:51`).
- `host_test.go` and `p6rows_test.go:62` check only `imp.Doc != ""`.
- `reference_test.go` uses the made-up entries Twin and Solo. The queries in `search_test.go` (mid, str, data, trim, line input, ?, elseif, wend, goto, e) match no word that the new text adds or removes in a way that changes the ranking.
- The German text lives only in `builtins/g3d.go`. No key in `ui/lang/wasbas/*.json` holds it, so `TestWasBasTranslations` does not change. A search for "benannten Knoten", "named node below an entity" and "a named node below the entity" outside node_modules finds only `builtins/g3d.go` and `host/registry.go`.
- IDE hover and search get their data at run time from `reference.JSON(lang)`. No copy of it is committed.
- The handbook hash covers DocEN only:
  - DocDE, the registry `Doc` and the prelude `.bas` files are not hashed.
  - `PreludeNames` does not change, because `Child` stays.
  - The handbook text already says "never 0" (`en/42-3d-look.md:151-160`, `:416`), so no Markdown changes.
- In the prelude, `Entity.Child` has no doc comment.
  - `TestG3dClasses` only compiles the class.
  - Its only caller is `internal/wasbas/testdata/conformance/g3d_classes.bas:42`. That line prints the handle, and the output stays the same because the model never returns 0.
  - No test or golden file pins line numbers in `g3d.bas`. The IR goldens contain no g3d prelude, and `exc_line_prelude.out` names only `collections.bas`.
- **Parity note (decision 7):**
  - R1 put `g.room(stmt)` in front of every FindChild registration in `gfx3d.js`, in both modes.
  - The Go model `findChild` (`host/g3d.go:388-402`) still says "Like gfx3d.js it does not check the entity limit" and does not check it.
  - R3 brings the Go model and its comment in line, so the registry Doc's "7" holds for both runtimes. It uses the same `g.room()` guard as `copyEntity`.
  - There is no new test for this, because reaching 50,000 entities is too heavy for a minimal check.
  - If the coordinator rules this out, drop Edit 3 and keep everything else; "7" in the registry Doc is still true for `gfx3d.js`.

- [ ] **Step 1: Impact check for the edited symbols**

Run:
```bash
for s in g3dBuiltins Registry findChild Child; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected:
- `g3dBuiltins` (`internal/wasbas/builtins/g3d.go`): one caller, `collect` in `builtins.go:84`.
- `Registry` (`internal/wasbas/host/registry.go`): as in B1b. Only a Doc string changes, and no row index moves.
- `findChild` has more than one match. Judge only `(*G3d).findChild` in `internal/wasbas/host/g3d.go`, whose one caller is `makeRow` (`:342`). The JS `findChild` in `gfx3d-assets.js` is not edited.
- `Child` is a common name. The index does not parse BASIC, so expect no entry for `internal/wasbas/prelude/g3d.bas` and treat that as UNKNOWN.

On HIGH or CRITICAL for one of the judged entries, stop and report. On UNKNOWN, confirm with:

Run:
```bash
git grep -n -e "g3dBuiltins()" -e "\.findChild(" -- internal/wasbas
git grep -n "\.Child(" -- internal/wasbas documentation/wasbas-manual scripts/wasbas ui/js/wasbas
```
Expected:
- First command: exactly these four lines:
  - `internal/wasbas/builtins/builtins.go:84`;
  - `internal/wasbas/builtins/g3d.go:35`;
  - `internal/wasbas/host/g3d.go:342`;
  - `internal/wasbas/host/g3d.go:390`.
- Second command: exactly one line, `internal/wasbas/testdata/conformance/g3d_classes.bas:42:Dim wheel As Entity = box.Child("wheel")`.

- [ ] **Step 2: Edit the four files**

Edit: `internal/wasbas/builtins/g3d.go`
Old:
```go
		p6(fn("FindChild", "3d", "Returns a handle for the named node below an entity, or 0.", nil,
			g3dOv("find_child", tI, e, arg("name", tStr))), "Gibt ein Handle für den benannten Knoten unterhalb einer Entity zurück, sonst 0."),
```
New:
```go
		p6(fn("FindChild", "3d", "Returns the handle of the named node below an entity, or of an empty child when no node has that name; never 0.", nil,
			g3dOv("find_child", tI, e, arg("name", tStr))), "Gibt das Handle des benannten Knotens unterhalb einer Entity zurück, sonst ein leeres Kind; nie 0."),
```

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	{Module: "wb_g3d", Name: "find_child", Params: []ValType{VI32, VStr, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "FindChild(entity, name): a named node below the entity, else 0 (model: one placeholder per name); 5h"},
```
New:
```go
	{Module: "wb_g3d", Name: "find_child", Params: []ValType{VI32, VStr, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "FindChild(entity, name): the named node below the entity, else an empty child, one per entity and lower-case name; never 0; 5h, 7"},
```

Edit: `internal/wasbas/host/g3d.go`
Old:
```go
// findChild is FindChild in model mode: one placeholder child per entity and lower-case name, memoised while it
// lives. Like gfx3d.js it does not check the entity limit.
func (g *G3d) findChild(h int32, name string) G3dResult {
	e := g.get(h, "")
	if e == nil {
		return g3dFail(5)
	}
	key := strconv.Itoa(int(h)) + ":" + strings.ToLower(name)
	if c, ok := g.memo[key]; ok && g.ents[c] != nil {
		return G3dResult{I: c}
	}
	c := g.register(newG3dEntity("child"), e)
	g.memo[key] = c
	return G3dResult{I: c}
}
```
New:
```go
// findChild is FindChild in model mode: one placeholder child per entity and lower-case name, memoised while it
// lives, so it never returns 0. Like gfx3d.js, a new placeholder needs room under the entity limit (error 7).
func (g *G3d) findChild(h int32, name string) G3dResult {
	e := g.get(h, "")
	if e == nil {
		return g3dFail(5)
	}
	key := strconv.Itoa(int(h)) + ":" + strings.ToLower(name)
	if c, ok := g.memo[key]; ok && g.ents[c] != nil {
		return G3dResult{I: c}
	}
	if !g.room() {
		return g3dFail(7)
	}
	c := g.register(newG3dEntity("child"), e)
	g.memo[key] = c
	return G3dResult{I: c}
}
```

Edit: `internal/wasbas/prelude/g3d.bas`. The dead branch goes, and the body takes the one-line form of `Mesh.Cube` and `Mesh.Copy`.
Old:
```basic
    Function Child(name As String) As Entity
        Dim c As Integer = FindChild(h, name)
        If c = 0 Then Return Nothing
        Return New Entity(c)
    End Function
```
New:
```basic
    Function Child(name As String) As Entity
        Return New Entity(FindChild(h, name))
    End Function
```

- [ ] **Step 3: Run the Go packages and the one case**

Run:
```bash
gofmt -l internal/wasbas && GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/builtins ./internal/wasbas/host ./internal/wasbas/prelude ./internal/wasbas/sema ./internal/wasbas/reference -count=1
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/conformance -run '^TestConformance$/^cases$/^g3d_classes$' -count=1 -v
```
Expected:
- `gofmt` prints nothing.
- Five `ok` lines, one for each package.
- Exactly one `--- PASS: TestConformance/cases/g3d_classes` line, no `FAIL` line, and the run ends with `ok  	aurago/internal/wasbas/conformance`. The `.out` stays as it is. Count that PASS line as the evidence.
- If a test fails, stop and report it. Do not change the test, and do not change `g3d_classes.out`.

- [ ] **Step 4: Rebuild the handbook text outputs and run the manual package**

If `documentation/wasbas-manual/manual.json` no longer says `"coverage": "partial"`, stop and report. A stale PDF is then an error, and `--html-only` cannot fix it.

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp npm run build:wasbas-manual -- --html-only && git status --short -- ui/wasbas-manual
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/manual/... -count=1
```
Expected:
- The build ends without `wasbas-manual:` errors. Warnings about the stale PDF or pending links are allowed, because coverage is partial.
- The status lists ` M ui/wasbas-manual/build.json`, whose `sourceHash` changed, plus any other text output the build rewrote. There are no deletions.
- The test run prints `ok` for `aurago/internal/wasbas/manual` and `aurago/internal/wasbas/manual/manualdata`. Those runs cover `TestFresh`, `TestCoverage`, `TestExamples` (which includes the handbook example "FindChild never returns 0") and `TestHashPin`.
- If `TestFresh` still says `ui/wasbas-manual is stale`, stop and report the logged source hashes.

- [ ] **Step 5: Commit**

The last argument expands to the `ui/wasbas-manual/` files that Step 4 rewrote. `git status` only reads.

Run:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "fix(wasbas): FindChild docs say never 0, and the model checks the entity cap" -- internal/wasbas/builtins/g3d.go internal/wasbas/host/registry.go internal/wasbas/host/g3d.go internal/wasbas/prelude/g3d.bas $(git status --porcelain -- ui/wasbas-manual | cut -c4-)
```
Expected:
- detect-changes reports PARTIAL because of foreign dirty files. Note it in the report: `partial` is not a clean check.
- The commit names the four source paths, `ui/wasbas-manual/build.json`, and any other `ui/wasbas-manual/` file that Step 4 listed.

**R3 self-check:**
- The EN and DE texts are word for word the ones the coordinator gave.
- The registry Doc keeps the file's "Name(args): description; errors" form.
- No placeholders.
- Every file stays far below 1,100 lines.
- The Old texts were checked at the head the task was written against.
- The one change beyond the docs is Edit 3, the Go-model parity for decision 7. It is marked above so it can be dropped.

<!-- END OF TASK R3 -->

## Self-review

- **Coverage of the decisions:**
  1. `g.copy` deletes `matOwner` for every material in the source subtree, arrays included, in real mode. Check: real-mode copy-repaint (R1 Step 2).
  2. `g.free` disposes the geometries and materials in `owned` across the subtree, skips `geoCache` and leaves textures alone. Emitter and point resources reach `owned` through `adopt`, otherwise `adopt` frees them, so no fx path is needed. ClearWorld already disposes. No new test.
  3. `stopLooped()` on the device covers every looped voice. `finish` calls it on `done` and keeps `reset()` otherwise. Check: through the runner with a fake audio context, plus a one-shot voice that must keep playing.
  4. `disposeG3d` frees the Rapier world first. It needs no g3d scene, and `dispose` is idempotent through `dead`. No new test.
  5. `initVendor` also runs for a `wb_phys` module that needs no loading, and `loading` is shown only during a load. No new test.
  6. Real-mode FindChild never returns 0: it gives a memoised placeholder of kind `'child'` under the entity, as the model branch does. No new test.
  7. `g.room(stmt)` comes before every FindChild registration, in both modes. No new test.
  8. The `.bas` uses `True` on three calls, and the `.out` is `4000 / 1000 / 0`, hand-computed. Go and Node both run it.
  - Items 9 and 10 are records only, with no task.
- **Test-first:** both new checks fail before the fix, with the exact messages in R1 Step 3, and pass after it (`g3d unit: 11 checks OK`). The existing suites run through `npm run test:wasbas`, which spawns the three unit files.
- **Placeholder scan:** every Edit holds complete code. "N" appears only in Expected lines, for counts that other parts set.
- **Old texts:** each is byte-for-byte from the dry worktree and unique in its file:
  - the `g.free` block, and the `g.copy` block with the `materials` comment;
  - the `find_child` def;
  - the `reset()` header line and the `stopEntity` entry;
  - the `finish` comment, the `reset` line, the `disposeG3d` head and the `need` block;
  - the A-contract anchor;
  - the three `.bas` and three `.out` lines.
  None of them overlaps the post-`c880bdb45` E1 or CR-C7 changes.
- **Names and signatures:**
  - Imports: `create_cube 't'`, `entity_color 'iit'`, `copy_entity 'it'`, `emit_sound 'iiddit'` (§5.1, §5.3).
  - Device methods: `reset`, `stopEntity`, and the new `stopLooped`.
  - Physics: `host.phys.sim.dispose` (D1, CR-D2).
  - Scene: `g.matOwner`, `g.geoCache`, `owned`, `g.room`, `g.placeholder` and `g.register(kind, obj, parent)` (`gfx3d-scene.js`).
  - Test helpers: `loadReal3d`, `sessionEnv`, `runMessage` and `wasmImporting` (existing).
- **Line budget:** every file stays far below 1,100. The largest is `runner.js` at 934.
- **Generate and commit lines:** no Generate steps.
  - R1 commits the four runtime files and `scripts/wasbas/test-g3d-unit.mjs`.
  - R2 commits the `.bas` and the `.out`.
  - Every path is explicit, and no out-of-repo path is committed.

<!-- END OF ADDENDUM R -->
