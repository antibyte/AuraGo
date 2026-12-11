# WasBas P6 — Part B: API surface, models and diagnostics

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the whole P6 BASIC API without the real renderer. Part B delivers:
- the 101 host rows (`wb_g3d` 93–175, `wb_phys` 176–191, `wb_snd` 192–193) and their JS defs (model behaviour plus the real-mode call sites of Part 0 §7.3);
- the builtins with English and German docs;
- WB2501, WB6006 and runtime error 73;
- the Go interpreter model, with an exact port of three's Object3D math checked against the real three;
- the six prelude classes in `g3d.bas`;
- four `g3d_` conformance cases that the Go interpreter and the Node runtime (model mode) both pass.

**Architecture:**
- **JS.** `gfx3d-scene.js` builds `host.g3d` (`R.createG3dScene`). It is the only runtime file that reads `WasBasThree`. In model mode every entity is a plain `Object3D`, so Node runs three's own transform math.
  - `gfx3d.js` holds all 83 `wb_g3d` defs. They validate the same way in both modes. Real mode calls `R.g3dRender`, `R.g3dAssets` and `R.g3dFx` (Part C).
  - `physics.js` holds the `wb_phys` model and the Rapier stub that D1 fills in. `audio.js` gains the two positional rows.
- **Go.** `host/g3dmath.go` ports three's math in three's order of operations. `host/g3d.go` and `host/g3dphys.go` are the model. `interp/g3d.go` dispatches every Phase 6 row before `mediaCall`.
- **Logs.** P6 f64 arguments are logged rounded to six decimals in both engines (P6-11).

**Tech Stack:**
- Go 1.27.4, standard library only.
- Classic-script runtime JS.
- ES-module scripts; Node ≥ 22.
- three 0.186.1: the vendor bundle at run time, and `node_modules/three` in the capture script.

**Files:**
- `internal/wasbas/host/cmdlog.go`: rounded P6 log arguments (B1a).
- `internal/wasbas/host/p6log_test.go` (new): `TestLogRounding` (B1a).
- `ui/js/wasbas/runtime/core.js`: rounded log arguments (B1a), message 73 (B4).
- `ui/js/wasbas/runtime/gfx3d-scene.js` (new): `R.createG3dScene`, the `host.g3d` record and its helpers (B1a).
- `scripts/test-wasbas.mjs`: `BUDGET_FILES` entries for the new runtime files (B1a, B1b, B2).
- `internal/wasbas/host/registry.go`: rows 93–193 and their index constants (B1b, B2).
- `internal/wasbas/host/host_test.go`: row-count pins, 176 and then 194 (B1b, B2).
- `internal/wasbas/host/p6rows_test.go` (new): `TestP6Rows` (B1b, B2).
- `internal/wasbas/host/js_sync_test.go`: the pairs `wb_g3d`/`gfx3d.js` and `wb_phys`/`physics.js` (B1b, B2).
- `internal/wasbas/codegen/debugmap.go`: the modules `gfx3d` and `physics` (B1b, B2).
- `ui/js/wasbas/runtime/gfx3d.js` (new): all `wb_g3d` defs, the asset kinds and the asset performers (B1b).
- `ui/js/wasbas/runtime/physics.js` (new): the `wb_phys` defs, `host.phys` and the simulation stub (B2).
- `ui/js/wasbas/runtime/audio.js`: `emit_sound`, `sound_listener`, `s.listener`, `s.freeEntity` (B2).
- `internal/wasbas/builtins/g3d.go` (new): the 83 3D builtins (B3).
- `internal/wasbas/builtins/phys.go` (new): 16 physics builtins and 2 sound builtins (B3).
- `internal/wasbas/builtins/builtins.go`: `collect` (B3).
- `internal/wasbas/builtins/builtins_test.go`: order, invariants, `TestP6Bindings` (B3).
- `documentation/wasbas-manual/manual.json`: coverage `partial` (B3).
- `ui/wasbas-manual/**` (generated): `--html-only` rebuilds (B3, B4).
- `internal/wasbas/diag/catalog.go`, `catalog_test.go`, `runtime.go`, `diag_test.go`: WB2501, WB6006, rt 73 (B4).
- `internal/wasbas/sema/g3dcheck.go` (new), `sema/calls.go`, `sema/sema_test.go`: literal checks (B4).
- `internal/wasbas/prelude/exceptions.bas`, `internal/wasbas/interp/interp.go`, `internal/wasbas/manual/manualdata/manualdata.go`: rt 73 (B4).
- `internal/wasbas/testdata/ir/try.l0.ir`, `try.l1.ir`, `qb_onerror.l0.ir`, `qb_onerror.l1.ir` (regenerated): the string table gains rt 73 (B4).
- `ui/lang/wasbas/*.json` (16 files): `wasbas.rt.73`, `wasbas.diag.WB2501`, `wasbas.diag.WB6006` (B4).
- `internal/wasbas/host/g3dmath.go` (new): the three math port (B5a).
- `internal/wasbas/host/g3d.go` (new): the `wb_g3d` model (B5a).
- `internal/wasbas/host/media.go`: the `g3d` field and `G3d()` (B5a).
- `scripts/wasbas/g3d-capture.mjs` (new): writes the transform table with the real three (B5a).
- `internal/wasbas/host/testdata/g3d_transforms.json` (generated): the capture (B5a).
- `internal/wasbas/host/g3d_test.go` (new): `TestG3dTransformsMatchThree` (B5a).
- `internal/wasbas/host/g3dphys.go` (new): the `wb_phys` and positional `wb_snd` model (B5b).
- `internal/wasbas/interp/g3d.go` (new): `g3dCall` (B5b).
- `internal/wasbas/interp/hostcall.go`: Phase 6 dispatch (B5b).
- `internal/wasbas/prelude/g3d.bas` (new), `prelude/prelude.go`, `prelude/prelude_test.go`, `prelude/g3d_test.go` (new): the classes (B6).
- `internal/wasbas/conformance/conformance.go`: the prefix `g3d_` (B7).
- `internal/wasbas/testdata/conformance/g3d_transforms`, `g3d_handles`, `g3d_classes`, `g3d_model` (`.bas` and `.out`, new): four cases (B7).

---

## Contract for later parts

**B.1 Tasks and batches.** Part 0's B1 is split into B1a and B1b, and its B5 into B5a and B5b (§17 allows this; change request 2).

| Task | Batch | Content |
|---|---|---|
| B1a | 2 | log rounding (Go, JS), `gfx3d-scene.js` |
| B1b | 2 | rows 93–175, `gfx3d.js`, `TestP6Rows`, JS-sync pair, debug-map module |
| B2 | 3 | rows 176–193, `physics.js`, `audio.js` defs |
| B3 | 3 | builtins, `TestP6Bindings`, coverage `partial` |
| B4 | 3 | WB2501, WB6006, rt 73, i18n |
| B5a | 4 | `g3dmath.go`, `g3d.go`, the capture and its table test |
| B5b | 4 | `g3dphys.go`, `interp/g3d.go`, dispatch |
| B6 | 4 | `g3d.bas` |
| B7 | 5 | `g3d_` conformance |

**B.2 `host.g3d`** (made by `R.createG3dScene(host, options)` on the first `wb_g3d` call; `host.g3dScene()` returns it and creates it when needed; `host.g3d` stays `null` until then):

| Field | Meaning |
|---|---|
| `three` | `globalThis.WasBasThree` |
| `scene` | the `THREE.Scene` (its world matrix is the identity) |
| `model` | `!!host.g3dModel` |
| `entities` | `Map` handle → entity record (B.3) |
| `handleOf` | `WeakMap` `Object3D` → handle |
| `textures` | `Map` handle → texture record (B.4) |
| `world` | `{clearColor, fog: {color, near, far, density}, sky: {top, horizon, ground} \| null, sun: {elevation, azimuth, turbidity} \| null, environment, shadows, exposure, bloom: {strength, radius, threshold}, version}`. Start values: `0`, all-zero fog, `null`, `null`, `1`, `false`, `1`, all-zero bloom, `0`. `version` counts the changes of `sky` and `sun`, so C2 rebuilds the environment when it changes. Colours are `0xRRGGBB`. |
| `nextEntity`, `nextTexture` | the next handles (start at 1, never reused) |
| `cameras` | the live camera handles in creation order. `RenderWorld 0` uses the last one. |
| `memo` | `Map` `"<entity>:<lower-case name>"` → `FindChild` handle |
| `dirty` | `Set` of built-mesh records whose geometry `flush()` must rebuild |
| `picked` | `{h, x, y, z}`; `projected` is `{x, y}`; `renderCamera` is the camera handle of the last `RenderWorld` |
| `pendingExt` | the lower-case extension (no dot) of the last `LoadMesh` request |
| `owned` | `Set` of every geometry, material and texture that B code created. C2's `dispose(g)` frees them; C3 adds what it loads. |
| `matOwner` | `WeakMap` material → the mesh that owns it (copy-on-write) |
| `geoCache` | the shared primitive geometries |

Helpers on `g`:
- `room(stmt)` raises 7 at 50,000 live entities.
- `register(kind, obj, parent)` adds `obj` to `parent` when given, calls `obj.rotation.reorder('YXZ')` and returns the new record.
- `free(rec)`, `clear()`.
- `contains(a, b)`.
- `lookAt(obj, x, y, z)` uses three's camera-and-light branch for every kind, so −Z faces the target.
- `turn(obj, x, y, z)` takes radians.
- `worldOf(obj)` returns the live `matrixWorld.elements`.
- `pose(obj)` returns `{position: [3], quaternion: [4]}`.
- `toLocal(parent, x, y, z)`.
- `pivot()`, `primitive(shape, a, b)`, `builtMesh()`, `newBuild()`, `addVertex`, `addTriangle`, `vertexColor`, `flush()`, `camera(fov)`, `light(kind, color, intensity)`, `placeholder(name)`, `copy(rec)`.
- `materials(rec, fn)`, `meshes(rec, fn)`, `shadow(rec, on, size, range)`.
- `textureRoom(stmt)`, `addTexture(tex, w, h, alpha)`, `freeTexture(trec)`, `repeat(trec, u, v)`, `imageRGBA(im)`, `hasAlpha(rgba)`.
- `applyFog()`.

**B.3 Entity record:** `{h, kind, obj, light, ortho, pickable, build, points, clips, emitter}`.
- `kind` is one of `pivot`, `mesh`, `built`, `camera`, `light`, `emitter`, `points`, `model` and `child`.
- `light` is the lower-case light kind, or `''`.
- `ortho` is the `CameraOrtho` height; 0 means perspective. C2 renders with it.
- `pickable` starts `true`.
- `build` is `{verts, tris, pos, uv, col, idx}` for `built`. The arrays are `null` in model mode.
- `points` counts the points of a cloud.
- `clips` is `AnimationClip[]` or `null`. It is copied to `CopyEntity` copies.
- `emitter` is `{max, rate, life, speed, spread, gx, gy, gz, startColor, endColor, startSize, endSize}`. The defaults are `0, 1, 1, 0, 0, 0, 0, 0xffffff, 0xffffff, 0.1, 0.1` after `max`, and B1b keeps it current. C4 may add its own state as `rec.fx`.
- Real-mode objects:
  - primitives are `Mesh` with a `MeshStandardMaterial` (white, roughness 0.5, metalness 0), casting and receiving shadows;
  - cameras are `PerspectiveCamera(fov, aspect, 0.1, 1000)`;
  - lights are the three light classes.
    - A directional or spot light sits at the origin with `target` an unregistered child at (0, 0, −1).
    - A spot light starts with angle 30° and penumbra 0.2.
    - A hemisphere light stays at (0, 1, 0), with a black ground colour.
- Model mode uses `Object3D` for every kind, with the same start positions.

**B.4 Texture record:** `{h, tex, width, height, alpha, repeatU, repeatV}`.
- `tex` is `null` in model mode and for Node real-mode `LoadTexture`.
- `alpha` is true when a pixel is transparent. The materials that use the texture as `color` then get `alphaTest 0.5`.

**B.5 Real-mode call sites in `gfx3d.js`.** They use exactly the names of Part 0 §7.3 and run only when `!g.model`.
- `RenderWorld` steps, in this order:
  1. `g.flush()`;
  2. `R.g3dAssets.advance(g, dt)`;
  3. `R.g3dFx.advance(g, dt)`, where `dt = host.gfx.dt`;
  4. (all modes) `host.snd.spatial(posOf, pose)` when it is a function;
  5. `R.g3dRender.frame(g, camRec, dev)`, only when `dev` (`options.gfxDevice`) exists.
- `ClearWorld`: `g.clear()`, then `R.g3dRender.dispose(g)`.
- `LoadMesh`: `R.g3dAssets.parseMesh(bytes, ext)` with `ext` one of `glb`, `gltf`, `obj`, `stl`. It is called from `host.assetKinds.mesh.decode` (browser, with `g.pendingExt`) and from `host.assetPerformers.mesh` (Node real mode). B registers `root` as kind `model` with `rec.clips = clips`.
- `R.g3dAssets.textureFromRGBA(w, h, rgba)` gets RGBA bytes with row 0 on top; alpha 0 marks a transparent pixel.
- `R.g3dAssets.findChild(rec, name)` gets the name as the program wrote it. A found node that already has a handle returns that handle. Otherwise B registers it as kind `child`. `null` gives 0.
- `R.g3dAssets.animate(g, rec, clip, speed)` and `R.g3dAssets.clipCount(rec)` are called for any kind.
- `R.g3dFx.pick(g, camRec, x, y, w, h)` and `R.g3dFx.project(camRec, x, y, z, w, h)` receive the camera record (`camRec.obj`, `camRec.ortho`) and `host.gfx.width`/`height`. B walks a picked object up to its nearest registered ancestor.
- `R.g3dFx.createEmitter(max, tex)` gets a three `Texture` or `null`.
- `R.g3dFx.configure(rec, field, values)` has three forms:
  - `'rate'` with `[perSecond, life]`;
  - `'motion'` with `[speed, spread, gx, gy, gz]`;
  - `'look'` with `[startColor, endColor, startSize, endSize]`, the colours as `0xRRGGBB`.
- `R.g3dFx.burst(rec, n)` and `R.g3dFx.createPoints(size)`.
- `R.g3dFx.addPoint(rec, x, y, z, color)`: `rec.points` is the count before the call.

**B.6 `host.phys`** (`physics.js`):
- The record is `{gravity: {x, y, z}, bodies: Map h → body, collisions: [], sim, moved(rec), entityFreed(h)}`.
- A body is `{h, kind, shape, mass, friction: 0.5, bounce: 0, linear: 0, angular: 0, vx, vy, vz, handle: null}`.
- `collisions` holds `{a, b, speed}` entries. `sim` is `null` in model mode.
- D1 replaces the body of `createSim(host, p)` in `physics.js`. B2's stub returns `null`.
- The returned object has these methods:
  - `add(rec, body, stmt)` may throw `WasBasRuntimeError(5, stmt)` when the geometry is empty;
  - `remove(body)`, `material(body)`, `damping(body)`;
  - `impulse(body, x, y, z)`, `velocity(body, x, y, z)`, `readVelocity(body)` → `{x, y, z}`, `sleeping(body)` → boolean;
  - `step(dt)` refills `p.collisions` with at most 64 entries;
  - `gravity(x, y, z)`, `moved(rec, body)`.
- `gfx3d.js` calls `host.phys.moved(rec)` after every transform setter, and `entityFreed(h)` for every freed handle.

**B.7 `host.snd` hooks** (`audio.js`, for D2):
- `s.listener` holds the handle set by `SoundListener`; 0 means the render camera.
- `s.freeEntity(h)` calls `dev.stopEntity(h)` when the device has it. D2 makes that function stop the looping voices of `h`.
- `EmitSound` calls `dev.play(buffer, volume, 0, pitch, sound, {entity, loop})`.
- D2 defines `s.spatial(posOf, pose)`:
  - `posOf(h)` returns `[x, y, z]`, or `null` for a dead handle;
  - `pose` is `{position, quaternion}` of the live listener entity, else of the render camera, else `null`.

**B.8 Assets.**
- `gfx3d.js` registers `host.assetKinds.mesh` and `.texture` (browser, A3's runner) as `{decode(bytes, env) → Promise, add(decoded, stmt) → handle}`.
- It also registers `host.assetPerformers.mesh` and `.texture` (Node).
- The texture `decode` uses `env.gfxDevice.decodeImage`. A side outside 1–4096 gives 53.
- The Node mesh performer returns a `Promise` in real mode. A rejection that is a `WasBasRuntimeError` keeps its number and detail; any other rejection is 53.

**B.9 Go model** (`host`, B5):
- `func (md *Media) G3d() *G3d` returns the model and creates it lazily.
- `func (g *G3d) Call(idx int, a G3dArgs) G3dResult`.
- `type G3dArgs struct{ I []int32; F []float64; S []string }` holds the BASIC arguments by type, in order, without the statement id.
- `type G3dResult struct{ I int32; F float64; Err int32 }`.
- `interp.g3dCall` turns the result into stmt or plain results.

**B.10 Conformance print helper** (all `g3d_` cases):

```
Sub P(t As String, v As Double)
    Print t & " " & CLng(v * 1000)
End Sub
```

**B.11 Coordinator notes (Part A dependencies, to reconcile with A's plan):**
- A2: `host.imports` has `wb_g3d: {}` and `wb_phys: {}`; createHost stores `host.assetBytes` and `host.g3dModel`; `wb.res_i32` passes `error.detail`.
- A2/A4: `host.performers.asset` and `host.perform()` return the performer's value, so Node can await a `Promise`.
- A3: the runner's `decodeAsset`/`assetReply` look up `host.assetKinds[type]`. `gfx3d.js` creates `host.assetKinds` with `host.assetKinds = host.assetKinds || {}`, so either way works.
- The anchors of B's edits sit in code A does not change:
  - in `core.js`: the `record` loop, its comment line and the `RUNTIME_MESSAGES` lines 67/91;
  - in `scripts/test-wasbas.mjs`: the line `path.join(RUNTIME_DIR, 'runner.js'),`;
  - in `audio.js`: the line `const s = { sounds: sounds, nextSound: 1, used: false };` and the `beep` def.
- The B5a capture calls `rotation.reorder('YXZ')` on each new object, as the runtime's `register` does. That also leaves `rotation.order` at `'YXZ'`, as §18.1 asks.

## Part 0 change requests

1. **Row-count pins (§13, row B1).**
   - Change: "194 at `:12-13` and `:135`" becomes "B1b pins 176 at `host_test.go:12-13` and `:135`; B2 pins 194".
   - Evidence: rows 176–193 belong to B2 (§15). `TestJSSyncImports` (`js_sync_test.go:65-108`) needs a def for every row, and the defs for those rows only arrive with `physics.js` and `audio.js` in B2.
   - Reason: a 194 pin in B1 cannot be green.
2. **Task split (§15).**
   - Change: B1 becomes B1a and B1b (both batch 2); B5 becomes B5a and B5b (both batch 4).
   - Evidence: `gfx3d.js` with its 83 rows and the Go model with the math port each exceed one 70 KB chunk (§17).
   - Reason: a task must never be cut in half.
3. **`CopyEntity` kinds (§5.1, row 129).**
   - Change: "5h" means the entity must be `pivot`, `mesh`, `built`, `model` or `child`. A camera, light, emitter or points entity gives 5.
   - Kind of the copy: `pivot` → `pivot`; `mesh` and `built` → `mesh`; `model` and `child` → `model`.
   - Evidence: §5 common errors ("not of the kind the call needs"). `DirectionalLight.js:93` and `SpotLight.js:165` clone `target` beside our target child. Emitters and points own C4 simulation state.
   - Reason: one rule in both engines, and no half-copied lights or emitters.
4. **Start positions.**
   - Change: a new hemisphere light starts at (0, 1, 0). Every other new entity starts at the origin. Directional and spot lights are reset to the origin, with their target child at (0, 0, −1).
   - Evidence:
     - `HemisphereLight.js:42`, `DirectionalLight.js:55` and `SpotLight.js:54` copy `Object3D.DEFAULT_UP`;
     - §5.1 says "Directional and spot lights shine along their local −Z";
     - a hemisphere light's direction is its position.
   - Reason: the model must print the same `EntityY`.
5. **`LightShadow` owns the shadow camera (§7.2 last bullet).**
   - Change: B1b's `LightShadow` sets the following:
     - `castShadow` and `mapSize`;
     - bias −0.0005 and normalBias 0.02;
     - for a directional light, a box ±range wide and ±4·range deep around the light;
     - for point and spot lights, `shadow.camera.far = range`.
   - A range ≤ 0 or NaN uses 20; it raises no error.
   - C2 only sets `renderer.shadowMap.enabled` from `world.shadows`, plus the soft type.
   - Evidence: §5.1 row 166 is a B1 def that already holds `light.shadow`. §7.2 puts the box in C2 although C2 never touches lights.
   - Reason: one owner for `light.shadow`.

---

### Task B1a: Rounded log arguments and the 3D scene helper

**Files:**
- Create: `internal/wasbas/host/p6log_test.go`
- Modify: `internal/wasbas/host/cmdlog.go`
- Modify: `ui/js/wasbas/runtime/core.js`
- Create: `ui/js/wasbas/runtime/gfx3d-scene.js`
- Modify: `scripts/test-wasbas.mjs`
- Test: `internal/wasbas/host/p6log_test.go`

Minimal tests: one Go test for P6-11 (§13 B1). The JS half has the same formula, and the B7 cases and the F demo logs cover it. `gfx3d-scene.js` gets a syntax check and the line budget; B7 exercises it.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/host/p6log_test.go`
```go
package host

import (
	"math"
	"reflect"
	"testing"
)

// TestLogRounding checks P6 Part 0 P6-11: an f64 argument of a wb_g3d,
// wb_phys or wb_snd.emit_sound call is logged as floor(v*1e6+0.5)/1e6,
// non-finite values keep their text, and every other call keeps all digits.
func TestLogRounding(t *testing.T) {
	third := 1.0 / 3
	var l cmdLog
	l.record("wb_g3d.position_entity", []any{int64(1), third, 1.0000004, -2.0000004, int64(0)})
	l.record("wb_gfx.pset", []any{third, 1.0000004, int64(7)})
	l.record("wb_phys.gravity", []any{math.Inf(1), math.NaN(), 0.25})
	l.record("wb_snd.play_sound", []any{int64(1), third, 0.0, 1.0})
	l.record("wb_snd.emit_sound", []any{int64(1), int64(2), third, 1.0, int64(0)})
	want := [][]any{
		{int64(1), 0.333333, 1.0, -2.0, int64(0)},
		{third, 1.0000004, int64(7)},
		{"Infinity", "NaN", 0.25},
		{int64(1), third, 0.0, 1.0},
		{int64(1), int64(2), 0.333333, 1.0, int64(0)},
	}
	got := l.snapshot().Last
	if len(got) != len(want) {
		t.Fatalf("%d logged calls, want %d", len(got), len(want))
	}
	for i, c := range got {
		if !reflect.DeepEqual(c.Args, want[i]) {
			t.Errorf("%s args %v, want %v", c.Name, c.Args, want[i])
		}
	}
}
```

- [ ] **Step 2: Run it and watch it fail**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host -run '(?i)(TestLogRounding)' -count=1
```
Expected: FAIL with `wb_g3d.position_entity args [1 0.3333333333333333 1.0000004 -2.0000004 0], want [1 0.333333 1 -2 0]` and the same for `wb_snd.emit_sound`.

- [ ] **Step 3: Impact check for `record`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "record" --direction upstream --repo .
```
Expected: `record` is an ambiguous name (§14). Judge only the method in `internal/wasbas/host/cmdlog.go` and the function in `ui/js/wasbas/runtime/core.js`. Their callers are `Media.Record` and `defineImport`.
- On HIGH or CRITICAL for either of them, stop and report.
- On UNKNOWN, confirm with the command below and go on:

```bash
git grep -n "log.record(\|record(host, full" -- internal/wasbas/host ui/js/wasbas/runtime
```
Expected: `internal/wasbas/host/media.go` (`md.log.record`), `ui/js/wasbas/runtime/core.js` (`record(host, full, keepLast, sig, args)`) and the new test.

- [ ] **Step 4: Round P6 f64 arguments in the Go log**

Edit: `internal/wasbas/host/cmdlog.go`
Old:
```go
	out := make([]any, len(args))
	for i, a := range args {
		out[i] = logValue(a)
	}
```
New:
```go
	round := roundsF64(name)
	out := make([]any, len(args))
	for i, a := range args {
		if f, ok := a.(float64); ok && round && !math.IsNaN(f) && !math.IsInf(f, 0) {
			a = math.Floor(float64(f*1e6)+0.5) / 1e6
		}
		out[i] = logValue(a)
	}
```

Edit: `internal/wasbas/host/cmdlog.go`
Old:
```go
// snapshot returns a copy of the log with Last oldest first.
```
New:
```go
// roundsF64 reports whether the f64 arguments of a call are logged rounded to
// six decimals (P6 Part 0 P6-11): every wb_g3d and wb_phys call and
// wb_snd.emit_sound, so Go and V8 agree when a last bit differs.
func roundsF64(name string) bool {
	return strings.HasPrefix(name, "wb_g3d.") || strings.HasPrefix(name, "wb_phys.") || name == "wb_snd.emit_sound"
}

// snapshot returns a copy of the log with Last oldest first.
```

- [ ] **Step 5: Run the test and see it pass**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host -count=1
```
Expected: `ok  	aurago/internal/wasbas/host`.

- [ ] **Step 6: Round P6 f64 arguments in the JS log**

Coordinator note: A2 edits `core.js` before this step. These anchors (the `record` comment and loop) are code A2 does not change.

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
  // record logs one call: a count for every import of wb_gfx, wb_in and wb_snd, and the last 64 calls of wb_gfx
```
New:
```js
  // roundsF64 reports whether the f64 arguments of a call are logged rounded to six decimals (P6 Part 0 P6-11):
  // every wb_g3d and wb_phys call and wb_snd.emit_sound, so Go and V8 agree when a last bit differs.
  function roundsF64(full) {
    return full.indexOf('wb_g3d.') === 0 || full.indexOf('wb_phys.') === 0 || full === 'wb_snd.emit_sound';
  }

  // record logs one call: a count for every import of wb_gfx, wb_in and wb_snd, and the last 64 calls of wb_gfx
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
    const logged = [];
    for (let i = 0; i < sig.length; i++) {
      const letter = sig.charCodeAt(i);
      if (letter !== 116) logged.push(logValue(letter, args[i]));
    }
```
New:
```js
    const logged = [];
    const round = roundsF64(full);
    for (let i = 0; i < sig.length; i++) {
      const letter = sig.charCodeAt(i);
      if (letter === 116) continue;
      const value = round && letter === 100 && Number.isFinite(args[i]) ? Math.floor(args[i] * 1e6 + 0.5) / 1e6 : args[i];
      logged.push(logValue(letter, value));
    }
```

- [ ] **Step 7: Create the scene helper**

File: `ui/js/wasbas/runtime/gfx3d-scene.js`
```js
// WasBas 3D scene helper (P6 Part 0 §7.3, P6-3). Classic script, loaded on demand after the vendor bundle
// three-core.iife.js and before gfx3d.js. R.createG3dScene(host, options) builds host.g3d: the three scene, the
// entity and texture tables, the world settings and the helpers that gfx3d.js and physics.js share (P6 Part B
// contract B.2-B.4). It is the only runtime file that reads globalThis.WasBasThree. In model mode
// (host.g3dModel) every entity is a plain Object3D without geometry or material, so Node runs three's real
// transform math without WebGL; the Go interpreter ports the same operations (internal/wasbas/host/g3d.go).
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const ENTITIES_MAX = 50000;
  const TEXTURES_MAX = 1024;
  const RGB_MASK = 0xffffff;
  const SPOT_ANGLE = Math.PI / 6;
  const SPOT_PENUMBRA = 0.2;
  const SLOT_PROPS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'bumpMap'];

  // defaultWorld is the start state of the world settings (contract B.2).
  function defaultWorld() {
    return {
      clearColor: 0,
      fog: { color: 0, near: 0, far: 0, density: 0 },
      sky: null,
      sun: null,
      environment: 1,
      shadows: false,
      exposure: 1,
      bloom: { strength: 0, radius: 0, threshold: 0 },
      version: 0,
    };
  }

  function createG3dScene(host, options) {
    const THREE = globalThis.WasBasThree;
    if (!THREE || typeof THREE.Scene !== 'function') throw new Error('wasbas: WasBasThree is not loaded');
    const model = !!host.g3dModel;
    const tv = new THREE.Vector3();
    const tt = new THREE.Vector3();
    const ts = new THREE.Vector3();
    const tm = new THREE.Matrix4();
    const tq = new THREE.Quaternion();
    const te = new THREE.Euler(0, 0, 0, 'YXZ');
    const tc = new THREE.Color();
    const g = {
      three: THREE,
      scene: new THREE.Scene(),
      model: model,
      options: options || {},
      entities: new Map(),
      handleOf: new WeakMap(),
      textures: new Map(),
      world: defaultWorld(),
      nextEntity: 1,
      nextTexture: 1,
      cameras: [],
      memo: new Map(),
      dirty: new Set(),
      picked: { h: 0, x: 0, y: 0, z: 0 },
      projected: { x: 0, y: 0 },
      renderCamera: 0,
      pendingExt: '',
      owned: new Set(),
      matOwner: new WeakMap(),
      geoCache: new Map(),
    };
    const owned = g.owned;

    function release(res) {
      owned.delete(res);
      res.dispose();
    }

    // room raises 7 at stmt when 50,000 entities are live (Part 0 §5 common errors).
    g.room = function (stmt) {
      if (g.entities.size >= ENTITIES_MAX) throw new R.WasBasRuntimeError(7, stmt);
    };

    // register gives obj the next entity handle. parent (an Object3D) receives obj first when given.
    // reorder('YXZ') switches the Euler order and keeps the orientation (P6-9), so a loaded child keeps its pose.
    g.register = function (kind, obj, parent) {
      if (parent) parent.add(obj);
      obj.rotation.reorder('YXZ');
      const h = g.nextEntity++;
      const rec = { h: h, kind: kind, obj: obj, light: '', ortho: 0, pickable: true, build: null, points: 0, clips: null, emitter: null };
      g.entities.set(h, rec);
      g.handleOf.set(obj, h);
      if (kind === 'camera') g.cameras.push(h);
      return rec;
    };

    // forget drops one handle: its tables, its body, its looping voices and a built geometry.
    function forget(h) {
      const rec = g.entities.get(h);
      g.entities.delete(h);
      g.handleOf.delete(rec.obj);
      g.dirty.delete(rec);
      const i = g.cameras.indexOf(h);
      if (i >= 0) g.cameras.splice(i, 1);
      if (!model && rec.kind === 'built') release(rec.obj.geometry);
      if (host.phys) host.phys.entityFreed(h);
      if (host.snd && typeof host.snd.freeEntity === 'function') host.snd.freeEntity(h);
    }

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

    // clear frees every entity and texture (ClearWorld); the handle counters and the world settings stay.
    g.clear = function () {
      for (const h of Array.from(g.entities.keys())) forget(h);
      g.scene.clear();
      g.memo.clear();
      for (const t of g.textures.values()) if (t.tex) release(t.tex);
      g.textures.clear();
    };

    // contains reports whether a is b or one of b's ancestors (the EntityParent cycle check).
    g.contains = function (a, b) {
      for (let o = b; o; o = o.parent) if (o === a) return true;
      return false;
    };

    // lookAt is Object3D.lookAt (Object3D.js:694-734) with its camera and light branch for every kind, so the
    // entity's -Z axis faces x, y, z (Part 0 §6.1, P6-9).
    g.lookAt = function (obj, x, y, z) {
      tt.set(x, y, z);
      const parent = obj.parent;
      obj.updateWorldMatrix(true, false);
      tv.setFromMatrixPosition(obj.matrixWorld);
      tm.lookAt(tv, tt, obj.up);
      obj.quaternion.setFromRotationMatrix(tm);
      if (parent) {
        tm.extractRotation(parent.matrixWorld);
        tq.setFromRotationMatrix(tm);
        obj.quaternion.premultiply(tq.invert());
      }
    };

    // turn multiplies obj's quaternion by the YXZ rotation x, y, z in radians (TurnEntity, §6.1).
    g.turn = function (obj, x, y, z) {
      obj.quaternion.multiply(tq.setFromEuler(te.set(x, y, z)));
    };

    // worldOf returns obj's world matrix elements (column-major, live) after updating its parents.
    g.worldOf = function (obj) {
      obj.updateWorldMatrix(true, false);
      return obj.matrixWorld.elements;
    };

    // pose is obj's world position and orientation for the sound listener (contract B.7).
    g.pose = function (obj) {
      obj.updateWorldMatrix(true, false);
      obj.matrixWorld.decompose(tv, tq, ts);
      return { position: [tv.x, tv.y, tv.z], quaternion: [tq.x, tq.y, tq.z, tq.w] };
    };

    // toLocal converts the world point x, y, z into parent's space (Object3D.worldToLocal).
    g.toLocal = function (parent, x, y, z) {
      return parent.worldToLocal(tv.set(x, y, z));
    };

    g.pivot = function () {
      return new THREE.Object3D();
    };

    g.placeholder = function (name) {
      const o = new THREE.Object3D();
      o.name = name;
      return o;
    };

    function cached(key, make) {
      let geo = g.geoCache.get(key);
      if (!geo) {
        geo = make();
        g.geoCache.set(key, geo);
        owned.add(geo);
      }
      return geo;
    }

    function standard(geo, vertexColors) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, vertexColors: vertexColors });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.matOwner.set(mat, mesh);
      owned.add(mat);
      return mesh;
    }

    // primitive is a new primitive mesh (§5.1): shape 'cube', 'sphere', 'cylinder', 'cone', 'plane' or 'torus'.
    // a is the segment count (the plane divisions; the thickness for a torus), b the torus segments. Sizes
    // are 1 m; the plane lies in XZ facing +Y; the torus has outer diameter 1 and tube diameter = thickness.
    g.primitive = function (shape, a, b) {
      if (model) return new THREE.Object3D();
      switch (shape) {
        case 'cube':
          return standard(cached('cube', function () {
            return new THREE.BoxGeometry(1, 1, 1);
          }), false);
        case 'sphere':
          return standard(cached('sphere:' + a, function () {
            return new THREE.SphereGeometry(0.5, a, Math.max(2, Math.round(a / 2)));
          }), false);
        case 'cylinder':
          return standard(cached('cylinder:' + a, function () {
            return new THREE.CylinderGeometry(0.5, 0.5, 1, a);
          }), false);
        case 'cone':
          return standard(cached('cone:' + a, function () {
            return new THREE.ConeGeometry(0.5, 1, a);
          }), false);
        case 'plane':
          return standard(cached('plane:' + a, function () {
            return new THREE.PlaneGeometry(1, 1, a, a).rotateX(-Math.PI / 2);
          }), false);
        default:
          return standard(cached('torus:' + a + ':' + b, function () {
            return new THREE.TorusGeometry(0.5 - a / 2, a / 2, Math.max(3, Math.round(b / 2)), b);
          }), false);
      }
    };

    // builtMesh is the object of CreateMesh: an empty geometry with vertex colours.
    g.builtMesh = function () {
      if (model) return new THREE.Object3D();
      const geo = new THREE.BufferGeometry();
      owned.add(geo);
      return standard(geo, true);
    };

    g.newBuild = function () {
      return { verts: 0, tris: 0, pos: model ? null : [], uv: model ? null : [], col: model ? null : [], idx: model ? null : [] };
    };

    // addVertex appends a white vertex and returns its index (AddVertex).
    g.addVertex = function (rec, x, y, z, u, v) {
      const b = rec.build;
      if (b.pos) {
        b.pos.push(x, y, z);
        b.uv.push(u, v);
        b.col.push(1, 1, 1);
        g.dirty.add(rec);
      }
      return b.verts++;
    };

    g.addTriangle = function (rec, a, b, c) {
      const build = rec.build;
      if (build.idx) {
        build.idx.push(a, b, c);
        g.dirty.add(rec);
      }
      build.tris++;
    };

    // vertexColor stores an sRGB colour as linear floats, as three's Color.setHex does.
    g.vertexColor = function (rec, i, color) {
      const b = rec.build;
      if (!b.col) return;
      tc.setHex(color & RGB_MASK);
      b.col[3 * i] = tc.r;
      b.col[3 * i + 1] = tc.g;
      b.col[3 * i + 2] = tc.b;
      g.dirty.add(rec);
    };

    // flush rebuilds the geometry of every changed built mesh (RenderWorld, CopyEntity; D1 calls it before a
    // collider is made).
    g.flush = function () {
      for (const rec of g.dirty) {
        const b = rec.build;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
        geo.setIndex(b.idx);
        geo.computeVertexNormals();
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
        release(rec.obj.geometry);
        rec.obj.geometry = geo;
        owned.add(geo);
      }
      g.dirty.clear();
    };

    g.camera = function (fov) {
      if (model) return new THREE.Object3D();
      const gfx = host.gfx;
      return new THREE.PerspectiveCamera(fov, gfx ? gfx.width / gfx.height : 16 / 9, 0.1, 1000);
    };

    // light makes a light object (contract B.3, change request 4): directional and spot lights sit at the origin
    // with an unregistered target child at (0, 0, -1), so they shine along their local -Z; a hemisphere light
    // keeps three's position (0, 1, 0), its sky direction. Model mode: an Object3D at the same position.
    g.light = function (kind, color, intensity) {
      if (model) {
        const o = new THREE.Object3D();
        if (kind === 'hemisphere') o.position.set(0, 1, 0);
        return o;
      }
      const c = new THREE.Color(color & RGB_MASK);
      let light;
      if (kind === 'ambient') light = new THREE.AmbientLight(c, intensity);
      else if (kind === 'hemisphere') light = new THREE.HemisphereLight(c, new THREE.Color(0), intensity);
      else if (kind === 'directional') light = new THREE.DirectionalLight(c, intensity);
      else if (kind === 'point') light = new THREE.PointLight(c, intensity, 0, 2);
      else light = new THREE.SpotLight(c, intensity, 0, SPOT_ANGLE, SPOT_PENUMBRA, 2);
      if (kind === 'directional' || kind === 'spot') {
        light.position.set(0, 0, 0);
        const target = new THREE.Object3D();
        target.position.set(0, 0, -1);
        light.add(target);
        light.target = target;
      }
      return light;
    };

    // shadow configures a light's shadow map (LightShadow, change request 5).
    g.shadow = function (rec, on, size, range) {
      if (model) return;
      const light = rec.obj;
      const r = range > 0 ? range : 20;
      light.castShadow = on !== 0;
      light.shadow.mapSize.set(size, size);
      // Depth bias of about 5 mm and a normal offset of 1.5 shadow texels for a directional light, whose box is 8r
      // deep; a PCF radius of 2 texels gives soft edges without acne (P6 Part C, CR-C3).
      const directional = rec.light === 'directional';
      light.shadow.bias = directional ? -0.005 / (8 * r) : -0.0005;
      light.shadow.normalBias = directional ? (3 * r) / size : 0.02;
      light.shadow.radius = 2;
      const cam = light.shadow.camera;
      if (rec.light === 'directional') {
        cam.left = -r;
        cam.right = r;
        cam.top = r;
        cam.bottom = -r;
        cam.near = -4 * r;
        cam.far = 4 * r;
      } else {
        cam.far = r;
      }
      cam.updateProjectionMatrix();
      if (light.shadow.map) {
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
    };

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
    g.materials = function (rec, fn) {
      if (model) return;
      rec.obj.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        const many = Array.isArray(o.material);
        const list = many ? o.material.slice() : [o.material];
        for (let i = 0; i < list.length; i++) {
          if (g.matOwner.get(list[i]) !== o) {
            list[i] = list[i].clone();
            g.matOwner.set(list[i], o);
            owned.add(list[i]);
          }
          fn(list[i]);
        }
        o.material = many ? list : list[0];
      });
    };

    // meshes calls fn(mesh) for every mesh in rec's subtree (EntityShadow).
    g.meshes = function (rec, fn) {
      if (model) return;
      rec.obj.traverse(function (o) {
        if (o.isMesh) fn(o);
      });
    };

    // textureRoom raises 7 at stmt when 1,024 textures are live.
    g.textureRoom = function (stmt) {
      if (g.textures.size >= TEXTURES_MAX) throw new R.WasBasRuntimeError(7, stmt);
    };

    // addTexture registers a texture (tex null in model mode and for Node LoadTexture) and returns its handle.
    g.addTexture = function (tex, w, h, alpha) {
      const id = g.nextTexture++;
      g.textures.set(id, { h: id, tex: tex, width: w, height: h, alpha: alpha, repeatU: 1, repeatV: 1 });
      if (tex) owned.add(tex);
      return id;
    };

    // freeTexture drops a texture and clears every material slot that still shows it.
    g.freeTexture = function (trec) {
      g.textures.delete(trec.h);
      if (!trec.tex) return;
      g.scene.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          for (const prop of SLOT_PROPS) {
            if (m[prop] === trec.tex) {
              m[prop] = null;
              m.needsUpdate = true;
            }
          }
        }
      });
      release(trec.tex);
    };

    // repeat sets a texture's UV repeat (TextureRepeat).
    g.repeat = function (trec, u, v) {
      trec.repeatU = u;
      trec.repeatV = v;
      if (!trec.tex) return;
      trec.tex.wrapS = THREE.RepeatWrapping;
      trec.tex.wrapT = THREE.RepeatWrapping;
      trec.tex.repeat.set(u, v);
      trec.tex.needsUpdate = true;
    };

    // imageRGBA turns a 2D image of gfx2d.js (pixels 0xRRGGBB, -1 transparent, row 0 on top) into RGBA bytes
    // for CreateTexture; alpha is true when a pixel is transparent.
    g.imageRGBA = function (im) {
      const n = im.w * im.h;
      const rgba = new Uint8Array(n * 4);
      let alpha = false;
      for (let i = 0, j = 0; i < n; i++, j += 4) {
        const px = im.pixels[i];
        if (px < 0) {
          alpha = true;
          continue;
        }
        rgba[j] = (px >> 16) & 255;
        rgba[j + 1] = (px >> 8) & 255;
        rgba[j + 2] = px & 255;
        rgba[j + 3] = 255;
      }
      return { rgba: rgba, alpha: alpha };
    };

    g.hasAlpha = function (rgba) {
      for (let j = 3; j < rgba.length; j += 4) if (rgba[j] < 255) return true;
      return false;
    };

    // applyFog mirrors world.fog on the scene in real mode (WorldFog, WorldFogDensity).
    g.applyFog = function () {
      if (model) return;
      const f = g.world.fog;
      if (f.density > 0) g.scene.fog = new THREE.FogExp2(f.color, f.density);
      else if (f.far > 0) g.scene.fog = new THREE.Fog(f.color, f.near, f.far);
      else g.scene.fog = null;
    };

    return g;
  }

  R.createG3dScene = createG3dScene;
})();
```

- [ ] **Step 8: Put the helper under the line budget**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  path.join(RUNTIME_DIR, 'runner.js'),
```
New:
```js
  path.join(RUNTIME_DIR, 'runner.js'),
  path.join(RUNTIME_DIR, 'gfx3d-scene.js'),
```

- [ ] **Step 9: Check syntax and run the Node suite**

```bash
node --check ui/js/wasbas/runtime/gfx3d-scene.js && node --check ui/js/wasbas/runtime/core.js && npm run test:wasbas
```
Expected: the two checks print nothing. The suite ends green; its line-budget report includes `gfx3d-scene.js` (under 1,100 lines). No conformance case and no demo log changes, because P6-11 rounds only P6 rows.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): round P6 log arguments and add the 3D scene helper" -- internal/wasbas/host/p6log_test.go internal/wasbas/host/cmdlog.go ui/js/wasbas/runtime/core.js ui/js/wasbas/runtime/gfx3d-scene.js scripts/test-wasbas.mjs
```
Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report); the commit names five paths.

### Task B1b: The `wb_g3d` rows and `gfx3d.js`

**Files:**
- Modify: `internal/wasbas/host/registry.go`
- Modify: `internal/wasbas/host/host_test.go`
- Create: `internal/wasbas/host/p6rows_test.go`
- Modify: `internal/wasbas/host/js_sync_test.go`
- Modify: `internal/wasbas/codegen/debugmap.go`
- Create: `ui/js/wasbas/runtime/gfx3d.js`
- Modify: `scripts/test-wasbas.mjs`
- Test: `internal/wasbas/host/p6rows_test.go`, `internal/wasbas/host/js_sync_test.go`

Minimal tests (§13 B1, change request 1):
- the row-count pins move to 176;
- `TestP6Rows` checks names, signatures and flags of rows 93–175;
- `TestJSSyncImports` gets the pair `{"wb_g3d", "gfx3d.js"}`.

The defs themselves run first in B7's conformance cases.

**Breaks and fixes:** `TestRegistryTable` (`host_test.go:12-13`) and `TestIoRows` (`:135-136`) pin 93 rows. This task moves both pins to 176.

- [ ] **Step 1: Impact check for the edited symbols**

Run each call on its own.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Registry" --direction upstream --repo .
```
Expected: `Registry` in `internal/wasbas/host/registry.go`, read by `index`, `Lookup`, the host tests and the builtins and lower tests. Rows are only appended, so no index moves. On HIGH or CRITICAL for that entry, stop and report. On UNKNOWN, confirm with:

```bash
git grep -n "host\.Registry\[\|Registry\[" -- internal/wasbas
```
Expected: index reads by `Idx*` constants and `h.Registry` only, which appending does not change.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "modules" --direction upstream --repo .
```
Expected: `modules` is ambiguous (§14). Judge only `(*gen).modules` in `internal/wasbas/codegen/debugmap.go`. On HIGH or CRITICAL for it, stop and report. On UNKNOWN, confirm with:

```bash
git grep -n "\.modules()" -- internal/wasbas/codegen
```
Expected: one call site in the debug-map builder.

```bash
for s in jsImportFiles TestRegistryTable TestIoRows; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: test-only symbols in `internal/wasbas/host/*_test.go`, with no production callers (LOW or UNKNOWN). On HIGH or CRITICAL, stop and report. On UNKNOWN, confirm with `git grep -n "jsImportFiles" -- internal/wasbas/host`: only `js_sync_test.go` should appear.

- [ ] **Step 2: Write the failing tests**

File: `internal/wasbas/host/p6rows_test.go`
```go
package host

import (
	"strings"
	"testing"
)

// p6G3d lists the wb_g3d rows of P6 Part 0 section 5.1 (indexes 93..175) as
// name:jsSig[:result] with i = VI32 and d = VF64; jsSig ends in t for a Stmt
// row.
const p6G3d = "render_world:it clear_color:i fog:iddt fog_density:idt sky:iii sun:dddt environment:dt shadows:i exposure:dt " +
	"bloom:dddt clear_world: create_camera:dt:i camera_fov:idt camera_range:iddt camera_ortho:idt camera_pick:iddt:i " +
	"picked_entity::i picked_x::d picked_y::d picked_z::d camera_project:idddt projected_x::d projected_y::d " +
	"create_pivot:t:i create_cube:t:i create_sphere:it:i create_cylinder:it:i create_cone:it:i create_plane:it:i " +
	"create_torus:dit:i create_mesh:t:i add_vertex:idddddt:i add_triangle:iiiit vertex_color:iiit load_mesh:st:i " +
	"find_child:ist:i copy_entity:it:i free_entity:it position_entity:idddit move_entity:idddt translate_entity:idddt " +
	"rotate_entity:idddt turn_entity:idddt scale_entity:idddt point_entity:iit look_at:idddt entity_parent:iiit " +
	"show_entity:it hide_entity:it entity_x:iit:d entity_y:iit:d entity_z:iit:d entity_pitch:it:d entity_yaw:it:d " +
	"entity_roll:it:d entity_distance:iit:d entity_pickable:iit entity_color:iit entity_pbr:iddt entity_emissive:iidt " +
	"entity_alpha:idt entity_wireframe:iit entity_flat:iit entity_shadow:iiit entity_texture:iist load_texture:st:i " +
	"create_texture:it:i texture_repeat:iddt free_texture:it create_light:sidt:i light_color:iidit light_range:idt " +
	"light_cone:iddt light_shadow:iiidt create_emitter:iit:i emitter_rate:iddt emitter_motion:idddddt " +
	"emitter_look:iiiddt emit_burst:iit create_points:dt:i add_point:idddit animate:iidt animation_count:it:i"

// TestP6Rows checks the P6 rows of P6 Part 0 section 5: names, JS signatures
// and results, module and file, Phase 6, Suspends with Fetch res_i32 exactly
// for load_mesh and load_texture, and no ErrCode or NoReturn.
func TestP6Rows(t *testing.T) {
	g3d := strings.Fields(p6G3d)
	if IdxG3dRenderWorld != 93 || IdxG3dAnimationCount != 175 || len(g3d) != 83 {
		t.Fatalf("IdxG3dRenderWorld %d, IdxG3dAnimationCount %d, %d names; want 93, 175 and 83", IdxG3dRenderWorld, IdxG3dAnimationCount, len(g3d))
	}
	checkP6Rows(t, IdxG3dRenderWorld, g3d, "wb_g3d", "gfx3d.js")
}

// checkP6Rows compares the rows from index first on with want.
func checkP6Rows(t *testing.T, first int, want []string, module, file string) {
	t.Helper()
	letter := map[ValType]string{VI32: "i", VF64: "d"}
	for i, w := range want {
		imp := Registry[first+i]
		got := imp.Name + ":" + jsSig(imp)
		if len(imp.Results) == 1 {
			got += ":" + letter[imp.Results[0]]
		}
		load := imp.Name == "load_mesh" || imp.Name == "load_texture"
		if got != w || len(imp.Results) > 1 || imp.Module != module || imp.JSFile != file || imp.Phase != 6 || imp.Doc == "" ||
			imp.Suspends != load || (load && imp.Fetch != "res_i32") || (!load && imp.Fetch != "") || imp.ErrCode || imp.NoReturn {
			t.Errorf("row %d = %+v, want %s", first+i+1, imp, w)
		}
	}
}
```

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
	if len(Registry) != 93 {
		t.Fatalf("Registry has %d rows, want 93", len(Registry))
```
New:
```go
	if len(Registry) != 176 {
		t.Fatalf("Registry has %d rows, want 176", len(Registry))
```

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
	if IdxIoOpen != 80 || IdxIoDeleteData != 92 || len(Registry) != 93 || len(want) != 13 {
		t.Fatalf("IdxIoOpen %d, IdxIoDeleteData %d, %d rows; want 80, 92 and 93", IdxIoOpen, IdxIoDeleteData, len(Registry))
```
New:
```go
	if IdxIoOpen != 80 || IdxIoDeleteData != 92 || len(Registry) != 176 || len(want) != 13 {
		t.Fatalf("IdxIoOpen %d, IdxIoDeleteData %d, %d rows; want 80, 92 and 176", IdxIoOpen, IdxIoDeleteData, len(Registry))
```

Edit: `internal/wasbas/host/js_sync_test.go`
Old:
```go
	{"wb_io", "storage.js"},
}
```
New:
```go
	{"wb_io", "storage.js"},
	{"wb_g3d", "gfx3d.js"},
}
```

- [ ] **Step 3: Run them and watch them fail**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host -count=1
```
Expected: FAIL (build), `undefined: IdxG3dRenderWorld` and `undefined: IdxG3dAnimationCount`.

- [ ] **Step 4: Add the 83 rows**

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	{Module: "wb_io", Name: "delete_data", Params: []ValType{VStr, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "DeleteData key; 5 key not 1..64 units; a missing key is no error"},
}
```
New:
```go
	{Module: "wb_io", Name: "delete_data", Params: []ValType{VStr, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "DeleteData key; 5 key not 1..64 units; a missing key is no error"},
	// P6 3D rows (P6 Part 0 section 5.1), indexes 93..175: module wb_g3d in gfx3d.js. 5h = not a live entity
	// of the needed kind; every Stmt row raises 73 on a device without WebGL2 (real runtime only).
	{Module: "wb_g3d", Name: "render_world", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "RenderWorld camera (0 = the newest live camera): advance, place voices, draw; 5h, 5 no live camera"},
	{Module: "wb_g3d", Name: "clear_color", Params: []ValType{VI32}, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldClearColor color (sRGB 0xRRGGBB)"},
	{Module: "wb_g3d", Name: "fog", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldFog color, near, far (far 0 = off); 5 near < 0 or 0 < far <= near"},
	{Module: "wb_g3d", Name: "fog_density", Params: []ValType{VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldFogDensity color, density (0 = off); 5 density < 0"},
	{Module: "wb_g3d", Name: "sky", Params: []ValType{VI32, VI32, VI32}, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldSky top, horizon, ground: a gradient sky dome"},
	{Module: "wb_g3d", Name: "sun", Params: []ValType{VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldSun elevation, azimuth (degrees), turbidity: a physical sky; 5 turbidity outside 1..20"},
	{Module: "wb_g3d", Name: "environment", Params: []ValType{VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldEnvironment intensity of the sky light; 5 < 0"},
	{Module: "wb_g3d", Name: "shadows", Params: []ValType{VI32}, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldShadows on: shadow maps on or off"},
	{Module: "wb_g3d", Name: "exposure", Params: []ValType{VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldExposure exposure of the tone mapping; 5 <= 0"},
	{Module: "wb_g3d", Name: "bloom", Params: []ValType{VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldBloom strength (0 = off), radius, threshold; 5 negative or radius > 1"},
	{Module: "wb_g3d", Name: "clear_world", JSFile: "gfx3d.js", Phase: 6, Doc: "ClearWorld: frees every entity and texture; the handle counters and world settings stay"},
	{Module: "wb_g3d", Name: "create_camera", Params: []ValType{VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateCamera(fov): a perspective camera looking along -Z; 5 fov outside 1..179, 7"},
	{Module: "wb_g3d", Name: "camera_fov", Params: []ValType{VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CameraFOV camera, fov; 5h, 5 outside 1..179"},
	{Module: "wb_g3d", Name: "camera_range", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CameraRange camera, near, far; 5h, 5 near <= 0 or far <= near"},
	{Module: "wb_g3d", Name: "camera_ortho", Params: []ValType{VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CameraOrtho camera, height (0 = perspective); 5h, 5 < 0"},
	{Module: "wb_g3d", Name: "camera_pick", Params: []ValType{VI32, VF64, VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CameraPick(camera, x, y): the entity under the screen pixel, else 0 (model: 0); 5h"},
	{Module: "wb_g3d", Name: "picked_entity", Results: []ValType{VI32}, JSFile: "gfx3d.js", Phase: 6, Doc: "PickedEntity(): the entity of the last CameraPick, else 0"},
	{Module: "wb_g3d", Name: "picked_x", Results: []ValType{VF64}, JSFile: "gfx3d.js", Phase: 6, Doc: "PickedX(): world x of the last pick"},
	{Module: "wb_g3d", Name: "picked_y", Results: []ValType{VF64}, JSFile: "gfx3d.js", Phase: 6, Doc: "PickedY(): world y of the last pick"},
	{Module: "wb_g3d", Name: "picked_z", Results: []ValType{VF64}, JSFile: "gfx3d.js", Phase: 6, Doc: "PickedZ(): world z of the last pick"},
	{Module: "wb_g3d", Name: "camera_project", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CameraProject camera, x, y, z: the screen point for ProjectedX/Y (model: 0, 0); 5h"},
	{Module: "wb_g3d", Name: "projected_x", Results: []ValType{VF64}, JSFile: "gfx3d.js", Phase: 6, Doc: "ProjectedX(): screen x of the last CameraProject"},
	{Module: "wb_g3d", Name: "projected_y", Results: []ValType{VF64}, JSFile: "gfx3d.js", Phase: 6, Doc: "ProjectedY(): screen y of the last CameraProject"},
	{Module: "wb_g3d", Name: "create_pivot", Params: []ValType{VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreatePivot(): an empty entity; 7"},
	{Module: "wb_g3d", Name: "create_cube", Params: []ValType{VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateCube(): a 1 m cube; 7"},
	{Module: "wb_g3d", Name: "create_sphere", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateSphere(segments): diameter 1 m; 5 segments outside 3..128, 7"},
	{Module: "wb_g3d", Name: "create_cylinder", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateCylinder(segments): 1 m high, diameter 1 m; 5 segments outside 3..128, 7"},
	{Module: "wb_g3d", Name: "create_cone", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateCone(segments): 1 m high, base diameter 1 m; 5 segments outside 3..128, 7"},
	{Module: "wb_g3d", Name: "create_plane", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreatePlane(divisions): 1 x 1 m in XZ facing +Y; 5 outside 1..256, 7"},
	{Module: "wb_g3d", Name: "create_torus", Params: []ValType{VF64, VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateTorus(thickness, segments): outer diameter 1 m; 5 thickness outside (0, 1) or segments outside 3..128, 7"},
	{Module: "wb_g3d", Name: "create_mesh", Params: []ValType{VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateMesh(): an empty mesh for AddVertex and AddTriangle; 7"},
	{Module: "wb_g3d", Name: "add_vertex", Params: []ValType{VI32, VF64, VF64, VF64, VF64, VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "AddVertex(mesh, x, y, z, u, v): the new vertex index; 5h (not a CreateMesh mesh), 7 at 1,000,000"},
	{Module: "wb_g3d", Name: "add_triangle", Params: []ValType{VI32, VI32, VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "AddTriangle mesh, a, b, c; 5h, 9 vertex index, 7 at 2,000,000"},
	{Module: "wb_g3d", Name: "vertex_color", Params: []ValType{VI32, VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "VertexColor mesh, index, color; 5h, 9 index"},
	{Module: "wb_g3d", Name: "load_mesh", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LoadMesh(path): .glb, .gltf, .obj or .stl from assets; 52 path or extension, 53 missing, 7; real only 53 decode, 73"},
	{Module: "wb_g3d", Name: "find_child", Params: []ValType{VI32, VStr, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "FindChild(entity, name): a named node below the entity, else 0 (model: one placeholder per name); 5h"},
	{Module: "wb_g3d", Name: "copy_entity", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CopyEntity(entity): a top-level copy with the local transform; 5h (pivot, mesh, model or child), 7"},
	{Module: "wb_g3d", Name: "free_entity", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "FreeEntity entity: frees its subtree, handles, bodies and looping voices; 5h"},
	{Module: "wb_g3d", Name: "position_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "PositionEntity entity, x, y, z, global; 5h"},
	{Module: "wb_g3d", Name: "move_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "MoveEntity entity, x, y, z along its own axes; 5h"},
	{Module: "wb_g3d", Name: "translate_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "TranslateEntity entity, x, y, z along its parent's axes; 5h"},
	{Module: "wb_g3d", Name: "rotate_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "RotateEntity entity, pitch, yaw, roll (degrees, order YXZ); 5h"},
	{Module: "wb_g3d", Name: "turn_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "TurnEntity entity, pitch, yaw, roll relative to the current rotation; 5h"},
	{Module: "wb_g3d", Name: "scale_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "ScaleEntity entity, x, y, z; 5h"},
	{Module: "wb_g3d", Name: "point_entity", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "PointEntity entity, target: turns -Z toward the target's world position; 5h"},
	{Module: "wb_g3d", Name: "look_at", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LookAt entity, x, y, z: turns -Z toward the world point; 5h"},
	{Module: "wb_g3d", Name: "entity_parent", Params: []ValType{VI32, VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityParent entity, parent (0 = scene), keepWorld; 5h, 5 cycle"},
	{Module: "wb_g3d", Name: "show_entity", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "ShowEntity entity; 5h"},
	{Module: "wb_g3d", Name: "hide_entity", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "HideEntity entity; 5h"},
	{Module: "wb_g3d", Name: "entity_x", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityX(entity, global): local or world x; 5h"},
	{Module: "wb_g3d", Name: "entity_y", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityY(entity, global): local or world y; 5h"},
	{Module: "wb_g3d", Name: "entity_z", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityZ(entity, global): local or world z; 5h"},
	{Module: "wb_g3d", Name: "entity_pitch", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityPitch(entity): local Euler x in degrees; 5h"},
	{Module: "wb_g3d", Name: "entity_yaw", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityYaw(entity): local Euler y in degrees; 5h"},
	{Module: "wb_g3d", Name: "entity_roll", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityRoll(entity): local Euler z in degrees; 5h"},
	{Module: "wb_g3d", Name: "entity_distance", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityDistance(a, b): the distance of the world positions; 5h"},
	{Module: "wb_g3d", Name: "entity_pickable", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityPickable entity, on; 5h"},
	{Module: "wb_g3d", Name: "entity_color", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityColor entity, color: every mesh material below; 5h"},
	{Module: "wb_g3d", Name: "entity_pbr", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityPBR entity, metalness, roughness; 5h, 5 outside 0..1"},
	{Module: "wb_g3d", Name: "entity_emissive", Params: []ValType{VI32, VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityEmissive entity, color, intensity; 5h, 5 < 0"},
	{Module: "wb_g3d", Name: "entity_alpha", Params: []ValType{VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityAlpha entity, alpha; 5h, 5 outside 0..1"},
	{Module: "wb_g3d", Name: "entity_wireframe", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityWireframe entity, on; 5h"},
	{Module: "wb_g3d", Name: "entity_flat", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityFlat entity, on: faceted shading; 5h"},
	{Module: "wb_g3d", Name: "entity_shadow", Params: []ValType{VI32, VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityShadow entity, cast, receive; 5h"},
	{Module: "wb_g3d", Name: "entity_texture", Params: []ValType{VI32, VI32, VStr, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityTexture entity, texture (0 removes), slot; 5h, 5 unknown texture or slot"},
	{Module: "wb_g3d", Name: "load_texture", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LoadTexture(path): an image file from assets as a texture; 52 path, 53 missing, 7; real only 53 decode"},
	{Module: "wb_g3d", Name: "create_texture", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateTexture(image): a texture with a copy of the image pixels; 5 unknown image, 7"},
	{Module: "wb_g3d", Name: "texture_repeat", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "TextureRepeat texture, u, v; 5 unknown texture, 5 <= 0"},
	{Module: "wb_g3d", Name: "free_texture", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "FreeTexture texture; 5 unknown texture"},
	{Module: "wb_g3d", Name: "create_light", Params: []ValType{VStr, VI32, VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateLight(kind, color, intensity): -1 = the kind's default; 5 kind, 5 intensity < 0 other than -1, 7"},
	{Module: "wb_g3d", Name: "light_color", Params: []ValType{VI32, VI32, VF64, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LightColor light, color, intensity, ground (hemisphere); 5h, 5 < 0"},
	{Module: "wb_g3d", Name: "light_range", Params: []ValType{VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LightRange light, distance (point, spot; 0 = endless); 5h, 5 kind, 5 < 0"},
	{Module: "wb_g3d", Name: "light_cone", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LightCone light, angle, penumbra (spot); 5h, 5 kind, 5 angle outside (0, 90] or penumbra outside 0..1"},
	{Module: "wb_g3d", Name: "light_shadow", Params: []ValType{VI32, VI32, VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LightShadow light, on, size, range; 5h, 5 ambient or hemisphere, 5 size not a power of two in 256..4096"},
	{Module: "wb_g3d", Name: "create_emitter", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateEmitter(max, texture): a particle emitter (model: no particles); 5 max outside 1..20000 or texture, 7"},
	{Module: "wb_g3d", Name: "emitter_rate", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EmitterRate emitter, perSecond, life; 5h, 5 rate < 0 or life <= 0"},
	{Module: "wb_g3d", Name: "emitter_motion", Params: []ValType{VI32, VF64, VF64, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EmitterMotion emitter, speed, spread, gx, gy, gz; 5h, 5 spread outside 0..180"},
	{Module: "wb_g3d", Name: "emitter_look", Params: []ValType{VI32, VI32, VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EmitterLook emitter, startColor, endColor, startSize, endSize; 5h, 5 size < 0"},
	{Module: "wb_g3d", Name: "emit_burst", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EmitBurst emitter, count (model: no particles); 5h, 5 count < 0"},
	{Module: "wb_g3d", Name: "create_points", Params: []ValType{VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreatePoints(size): an empty point cloud; 5 <= 0, 7"},
	{Module: "wb_g3d", Name: "add_point", Params: []ValType{VI32, VF64, VF64, VF64, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "AddPoint points, x, y, z, color; 5h, 7 at 200,000"},
	{Module: "wb_g3d", Name: "animate", Params: []ValType{VI32, VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "Animate entity, clip (-1 stops), speed (model: no effect); 5h, 5 clip < -1"},
	{Module: "wb_g3d", Name: "animation_count", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "AnimationCount(entity): the clips of a loaded model (model: 0); 5h"},
}
```

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	IdxIoLoadData
	IdxIoDeleteData
)
```
New:
```go
	IdxIoLoadData
	IdxIoDeleteData
)

// Registry indexes of the P6 3D imports (P6 Part 0 section 5.1), in row order.
const (
	IdxG3dRenderWorld = 93 + iota
	IdxG3dClearColor
	IdxG3dFog
	IdxG3dFogDensity
	IdxG3dSky
	IdxG3dSun
	IdxG3dEnvironment
	IdxG3dShadows
	IdxG3dExposure
	IdxG3dBloom
	IdxG3dClearWorld
	IdxG3dCreateCamera
	IdxG3dCameraFOV
	IdxG3dCameraRange
	IdxG3dCameraOrtho
	IdxG3dCameraPick
	IdxG3dPickedEntity
	IdxG3dPickedX
	IdxG3dPickedY
	IdxG3dPickedZ
	IdxG3dCameraProject
	IdxG3dProjectedX
	IdxG3dProjectedY
	IdxG3dCreatePivot
	IdxG3dCreateCube
	IdxG3dCreateSphere
	IdxG3dCreateCylinder
	IdxG3dCreateCone
	IdxG3dCreatePlane
	IdxG3dCreateTorus
	IdxG3dCreateMesh
	IdxG3dAddVertex
	IdxG3dAddTriangle
	IdxG3dVertexColor
	IdxG3dLoadMesh
	IdxG3dFindChild
	IdxG3dCopyEntity
	IdxG3dFreeEntity
	IdxG3dPositionEntity
	IdxG3dMoveEntity
	IdxG3dTranslateEntity
	IdxG3dRotateEntity
	IdxG3dTurnEntity
	IdxG3dScaleEntity
	IdxG3dPointEntity
	IdxG3dLookAt
	IdxG3dEntityParent
	IdxG3dShowEntity
	IdxG3dHideEntity
	IdxG3dEntityX
	IdxG3dEntityY
	IdxG3dEntityZ
	IdxG3dEntityPitch
	IdxG3dEntityYaw
	IdxG3dEntityRoll
	IdxG3dEntityDistance
	IdxG3dEntityPickable
	IdxG3dEntityColor
	IdxG3dEntityPBR
	IdxG3dEntityEmissive
	IdxG3dEntityAlpha
	IdxG3dEntityWireframe
	IdxG3dEntityFlat
	IdxG3dEntityShadow
	IdxG3dEntityTexture
	IdxG3dLoadTexture
	IdxG3dCreateTexture
	IdxG3dTextureRepeat
	IdxG3dFreeTexture
	IdxG3dCreateLight
	IdxG3dLightColor
	IdxG3dLightRange
	IdxG3dLightCone
	IdxG3dLightShadow
	IdxG3dCreateEmitter
	IdxG3dEmitterRate
	IdxG3dEmitterMotion
	IdxG3dEmitterLook
	IdxG3dEmitBurst
	IdxG3dCreatePoints
	IdxG3dAddPoint
	IdxG3dAnimate
	IdxG3dAnimationCount
)
```

- [ ] **Step 5: Run the host tests: rows green, JS sync red**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host -count=1
```
Expected: `TestRegistryTable`, `TestIoRows` and `TestP6Rows` pass. `TestJSSyncImports` fails with `read ui/js/wasbas/runtime/gfx3d.js: … no such file` (or the Windows equivalent).

- [ ] **Step 6: Create `gfx3d.js`**

File: `ui/js/wasbas/runtime/gfx3d.js`
```js
// WasBas 3D module wb_g3d (P6 Part 0 §5.1, §7.3). Classic script, loaded on demand after gfx3d-scene.js: the 83
// imports of module "wb_g3d", the asset kinds 'mesh' and 'texture' and their Node performers. A row with a
// statement id raises its errors at that statement; on a device without context() (the Canvas2D device) it raises
// 73. Model mode (host.g3dModel) validates and keeps the transforms exactly as the real mode does but makes no
// geometry, materials, picks, particles or animations (Part 0 §6.3). Real mode calls the Part C helpers
// R.g3dRender, R.g3dAssets and R.g3dFx (P6 Part B contract B.5). This file never reads WasBasThree: the scene
// helper (gfx3d-scene.js) makes every three object.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const RGB_MASK = 0xffffff;
  const D2R = Math.PI / 180;
  const R2D = 180 / Math.PI;
  const NO_WEBGL2 = '3D graphics need WebGL2';
  const MESH_EXTS = ['glb', 'gltf', 'obj', 'stl'];
  const VERTS_MAX = 1000000;
  const TRIS_MAX = 2000000;
  const POINTS_MAX = 200000;
  const TEXTURE_SIDE_MAX = 4096;
  const LIGHT_DEFAULTS = new Map([['ambient', 0.4], ['hemisphere', 1], ['directional', 2.5], ['point', 30], ['spot', 60]]);
  const SLOTS = new Map([['color', 'map'], ['emissive', 'emissiveMap'], ['normal', 'normalMap'], ['roughness', 'roughnessMap'], ['bump', 'bumpMap']]);
  const CAMERA = { camera: true };
  const LIGHT = { light: true };
  const BUILT = { built: true };
  const EMITTER = { emitter: true };
  const POINTS = { points: true };
  const COPYABLE = { pivot: true, mesh: true, built: true, model: true, child: true };
  const COPY_KIND = { pivot: 'pivot', mesh: 'mesh', built: 'mesh', model: 'model', child: 'model' };

  function fail(n, stmt) {
    throw new R.WasBasRuntimeError(n, stmt);
  }

  // extOf is the lower-case extension of the last path segment without its dot, as Go's path.Ext gives it.
  function extOf(path) {
    const dot = path.lastIndexOf('.');
    return dot > path.lastIndexOf('/') ? path.slice(dot + 1).toLowerCase() : '';
  }

  function installG3d(host, options) {
    const opts = options || {};
    const dev = opts.gfxDevice || null;
    const no3d = !!dev && typeof dev.context !== 'function';
    host.g3d = null;
    host.g3dScene = function () {
      if (!host.g3d) host.g3d = R.createG3dScene(host, opts);
      return host.g3d;
    };
    const scene = host.g3dScene;

    // unavailable is every statement-id row on a device without WebGL2 (P6-12): error 73 with its detail.
    function unavailable() {
      throw new R.WasBasRuntimeError(73, arguments[arguments.length - 1], NO_WEBGL2);
    }
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_g3d', name, sig, no3d && sig.indexOf('t') >= 0 ? unavailable : fn);
    };

    // entity returns the live record of handle h or raises 5 at stmt (5h); kinds, when given, limits the kinds.
    function entity(h, stmt, kinds) {
      const rec = scene().entities.get(h);
      if (!rec || (kinds && !kinds[rec.kind])) fail(5, stmt);
      return rec;
    }

    // moved tells the physics bridge that a transform setter changed rec (Part D moves its body).
    function moved(rec) {
      if (host.phys) host.phys.moved(rec);
    }

    // addTop registers obj as a new top-level entity and returns its handle.
    function addTop(kind, obj) {
      const g = scene();
      return g.register(kind, obj, g.scene).h;
    }

    // posOf is the world position of a live entity for the sound voices (contract B.7), else null.
    function posOf(h) {
      const g = host.g3d;
      const rec = g ? g.entities.get(h) : undefined;
      if (!rec) return null;
      const e = g.worldOf(rec.obj);
      return [e[12], e[13], e[14]];
    }

    // listenerPose is the pose of the SoundListener entity while it lives, else of the render camera.
    function listenerPose() {
      const g = host.g3d;
      const chosen = host.snd && host.snd.listener ? g.entities.get(host.snd.listener) : undefined;
      const rec = chosen || g.entities.get(g.renderCamera);
      return rec ? g.pose(rec.obj) : null;
    }

    // addModel registers a loaded mesh (in model mode an empty one) as a top-level 'model' entity.
    function addModel(decoded, stmt) {
      const g = scene();
      g.room(stmt);
      const rec = g.register('model', decoded ? decoded.root : g.pivot(), g.scene);
      rec.clips = decoded ? decoded.clips : null;
      return rec.h;
    }

    // addTextureRGBA registers a decoded image as a texture: a side outside 1..4096 is 53, the cap 7.
    function addTextureRGBA(w, h, rgba, stmt) {
      const g = scene();
      if (!(w >= 1 && w <= TEXTURE_SIDE_MAX && h >= 1 && h <= TEXTURE_SIDE_MAX) || !rgba || rgba.length < w * h * 4) fail(53, stmt);
      g.textureRoom(stmt);
      const tex = g.model ? null : R.g3dAssets.textureFromRGBA(w, h, rgba);
      return g.addTexture(tex, w, h, g.hasAlpha(rgba));
    }

    // settle stores the handle that make returns for a Node asset request, or the error it raises.
    function settle(request, make) {
      try {
        host.result.i32 = make();
      } catch (err) {
        if (!(err instanceof R.WasBasRuntimeError)) throw err;
        host.result.error = { number: err.number, stmt: request.stmt, detail: err.detail };
      }
    }

    function assetBytes(request) {
      return typeof host.assetBytes === 'function' ? host.assetBytes(request.path) : null;
    }

    // The runner's decoders (Part A contract C-A3): a mesh parses in real mode; a texture decodes through the
    // canvas device.
    host.assetKinds = host.assetKinds || {};
    host.assetKinds.mesh = {
      decode: function (bytes) {
        const g = scene();
        return g.model ? Promise.resolve(null) : R.g3dAssets.parseMesh(bytes, g.pendingExt);
      },
      add: function (decoded, stmt) {
        return addModel(decoded, stmt);
      },
    };
    host.assetKinds.texture = {
      decode: function (bytes, env) {
        return new Promise(function (resolve) {
          if (!env || !env.gfxDevice) throw new Error('no canvas device');
          resolve(env.gfxDevice.decodeImage(bytes));
        });
      },
      add: function (decoded, stmt) {
        return addTextureRGBA(decoded.width, decoded.height, decoded.data, stmt);
      },
    };

    // The Node performers (Part 0 §6.3): a missing asset is 53; model mode adds an empty model or a texture
    // handle at once; real mode parses the mesh and returns a Promise that never rejects (Part A contract C-A2).
    host.assetPerformers.mesh = function (request) {
      const bytes = assetBytes(request);
      if (!bytes) {
        R.assetMissing(host, request);
        return undefined;
      }
      if (scene().model) {
        settle(request, function () {
          return addModel(null, request.stmt);
        });
        return undefined;
      }
      return R.g3dAssets.parseMesh(bytes, extOf(request.path)).then(function (decoded) {
        settle(request, function () {
          return addModel(decoded, request.stmt);
        });
      }, function (err) {
        const known = err instanceof R.WasBasRuntimeError;
        host.result.error = { number: known ? err.number : 53, stmt: request.stmt, detail: known ? err.detail : '' };
      });
    };
    host.assetPerformers.texture = function (request) {
      if (!assetBytes(request)) {
        R.assetMissing(host, request);
        return undefined;
      }
      settle(request, function () {
        const g = scene();
        g.textureRoom(request.stmt);
        return g.addTexture(null, 0, 0, false);
      });
      return undefined;
    };

    // World (rows 93-103).
    def('render_world', 'it', function (camera, stmt) {
      const g = scene();
      let h = camera;
      if (h === 0) {
        if (g.cameras.length === 0) fail(5, stmt);
        h = g.cameras[g.cameras.length - 1];
      }
      const cam = entity(h, stmt, CAMERA);
      if (host.gfx) host.gfx.open = true;
      g.renderCamera = cam.h;
      if (!g.model) {
        const dt = host.gfx ? host.gfx.dt : 1 / 60;
        g.flush();
        R.g3dAssets.advance(g, dt);
        R.g3dFx.advance(g, dt);
      }
      if (host.snd && typeof host.snd.spatial === 'function') host.snd.spatial(posOf, listenerPose());
      if (!g.model && dev) R.g3dRender.frame(g, cam, dev);
    });
    def('clear_color', 'i', function (color) {
      scene().world.clearColor = color & RGB_MASK;
    });
    def('fog', 'iddt', function (color, near, far, stmt) {
      const g = scene();
      if (!(near >= 0) || far !== far || (far > 0 && far <= near)) fail(5, stmt);
      g.world.fog = { color: color & RGB_MASK, near: near, far: far > 0 ? far : 0, density: 0 };
      g.applyFog();
    });
    def('fog_density', 'idt', function (color, density, stmt) {
      const g = scene();
      if (!(density >= 0)) fail(5, stmt);
      g.world.fog = { color: color & RGB_MASK, near: 0, far: 0, density: density };
      g.applyFog();
    });
    def('sky', 'iii', function (top, horizon, ground) {
      const w = scene().world;
      w.sky = { top: top & RGB_MASK, horizon: horizon & RGB_MASK, ground: ground & RGB_MASK };
      w.sun = null;
      w.version++;
    });
    def('sun', 'dddt', function (elevation, azimuth, turbidity, stmt) {
      const w = scene().world;
      if (!(turbidity >= 1 && turbidity <= 20)) fail(5, stmt);
      w.sun = { elevation: elevation, azimuth: azimuth, turbidity: turbidity };
      w.sky = null;
      w.version++;
    });
    def('environment', 'dt', function (intensity, stmt) {
      const w = scene().world;
      if (!(intensity >= 0)) fail(5, stmt);
      w.environment = intensity;
    });
    def('shadows', 'i', function (on) {
      scene().world.shadows = on !== 0;
    });
    def('exposure', 'dt', function (exposure, stmt) {
      const w = scene().world;
      if (!(exposure > 0)) fail(5, stmt);
      w.exposure = exposure;
    });
    def('bloom', 'dddt', function (strength, radius, threshold, stmt) {
      const w = scene().world;
      if (!(strength >= 0 && radius >= 0 && radius <= 1 && threshold >= 0)) fail(5, stmt);
      w.bloom = { strength: strength, radius: radius, threshold: threshold };
    });
    def('clear_world', '', function () {
      const g = scene();
      g.clear();
      if (!g.model) R.g3dRender.dispose(g);
    });

    // Cameras, picking and projection (rows 104-115).
    def('create_camera', 'dt', function (fov, stmt) {
      const g = scene();
      if (!(fov >= 1 && fov <= 179)) fail(5, stmt);
      g.room(stmt);
      return addTop('camera', g.camera(fov));
    });
    def('camera_fov', 'idt', function (h, fov, stmt) {
      const rec = entity(h, stmt, CAMERA);
      if (!(fov >= 1 && fov <= 179)) fail(5, stmt);
      if (rec.obj.isPerspectiveCamera) {
        rec.obj.fov = fov;
        rec.obj.updateProjectionMatrix();
      }
    });
    def('camera_range', 'iddt', function (h, near, far, stmt) {
      const rec = entity(h, stmt, CAMERA);
      if (!(near > 0 && far > near)) fail(5, stmt);
      if (rec.obj.isPerspectiveCamera) {
        rec.obj.near = near;
        rec.obj.far = far;
        rec.obj.updateProjectionMatrix();
      }
    });
    def('camera_ortho', 'idt', function (h, height, stmt) {
      const rec = entity(h, stmt, CAMERA);
      if (!(height >= 0)) fail(5, stmt);
      rec.ortho = height;
    });
    def('camera_pick', 'iddt', function (h, x, y, stmt) {
      const g = scene();
      const cam = entity(h, stmt, CAMERA);
      g.picked = { h: 0, x: 0, y: 0, z: 0 };
      if (g.model) return 0;
      const hit = R.g3dFx.pick(g, cam, x, y, host.gfx.width, host.gfx.height);
      let o = hit ? hit.obj : null;
      while (o && !g.handleOf.has(o)) o = o.parent;
      if (!o) return 0;
      g.picked = { h: g.handleOf.get(o), x: hit.point.x, y: hit.point.y, z: hit.point.z };
      return g.picked.h;
    });
    def('picked_entity', '', function () {
      return host.g3d ? host.g3d.picked.h : 0;
    });
    def('picked_x', '', function () {
      return host.g3d ? host.g3d.picked.x : 0;
    });
    def('picked_y', '', function () {
      return host.g3d ? host.g3d.picked.y : 0;
    });
    def('picked_z', '', function () {
      return host.g3d ? host.g3d.picked.z : 0;
    });
    def('camera_project', 'idddt', function (h, x, y, z, stmt) {
      const g = scene();
      const cam = entity(h, stmt, CAMERA);
      if (g.model) {
        g.projected = { x: 0, y: 0 };
        return;
      }
      const p = R.g3dFx.project(cam, x, y, z, host.gfx.width, host.gfx.height);
      g.projected = { x: p.x, y: p.y };
    });
    def('projected_x', '', function () {
      return host.g3d ? host.g3d.projected.x : 0;
    });
    def('projected_y', '', function () {
      return host.g3d ? host.g3d.projected.y : 0;
    });

    // Primitives and built meshes (rows 116-126).
    function primitive(shape, a, b, stmt) {
      const g = scene();
      g.room(stmt);
      return addTop('mesh', g.primitive(shape, a, b));
    }
    function segments(n, stmt) {
      if (!(n >= 3 && n <= 128)) fail(5, stmt);
    }
    def('create_pivot', 't', function (stmt) {
      const g = scene();
      g.room(stmt);
      return addTop('pivot', g.pivot());
    });
    def('create_cube', 't', function (stmt) {
      return primitive('cube', 0, 0, stmt);
    });
    def('create_sphere', 'it', function (n, stmt) {
      segments(n, stmt);
      return primitive('sphere', n, 0, stmt);
    });
    def('create_cylinder', 'it', function (n, stmt) {
      segments(n, stmt);
      return primitive('cylinder', n, 0, stmt);
    });
    def('create_cone', 'it', function (n, stmt) {
      segments(n, stmt);
      return primitive('cone', n, 0, stmt);
    });
    def('create_plane', 'it', function (n, stmt) {
      if (!(n >= 1 && n <= 256)) fail(5, stmt);
      return primitive('plane', n, 0, stmt);
    });
    def('create_torus', 'dit', function (thickness, n, stmt) {
      if (!(thickness > 0 && thickness < 1)) fail(5, stmt);
      segments(n, stmt);
      return primitive('torus', thickness, n, stmt);
    });
    def('create_mesh', 't', function (stmt) {
      const g = scene();
      g.room(stmt);
      const rec = g.register('built', g.builtMesh(), g.scene);
      rec.build = g.newBuild();
      return rec.h;
    });
    def('add_vertex', 'idddddt', function (h, x, y, z, u, v, stmt) {
      const rec = entity(h, stmt, BUILT);
      if (rec.build.verts >= VERTS_MAX) fail(7, stmt);
      return scene().addVertex(rec, x, y, z, u, v);
    });
    def('add_triangle', 'iiiit', function (h, a, b, c, stmt) {
      const rec = entity(h, stmt, BUILT);
      const n = rec.build.verts;
      if (!(a >= 0 && a < n && b >= 0 && b < n && c >= 0 && c < n)) fail(9, stmt);
      if (rec.build.tris >= TRIS_MAX) fail(7, stmt);
      scene().addTriangle(rec, a, b, c);
    });
    def('vertex_color', 'iiit', function (h, i, color, stmt) {
      const rec = entity(h, stmt, BUILT);
      if (!(i >= 0 && i < rec.build.verts)) fail(9, stmt);
      scene().vertexColor(rec, i, color);
    });

    // Models, children, copies (rows 127-130).
    def('load_mesh', 'st', function (path, stmt) {
      const ext = extOf(path);
      if (!R.validAssetPath(path) || MESH_EXTS.indexOf(ext) < 0) fail(52, stmt);
      scene().pendingExt = ext;
      host.pending = { kind: 'asset', type: 'mesh', path: path, stmt: stmt };
      return 1;
    });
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
    def('copy_entity', 'it', function (h, stmt) {
      const g = scene();
      const rec = entity(h, stmt, COPYABLE);
      g.room(stmt);
      const copy = g.register(COPY_KIND[rec.kind], g.copy(rec), g.scene);
      copy.clips = rec.clips;
      copy.pickable = rec.pickable;
      return copy.h;
    });
    def('free_entity', 'it', function (h, stmt) {
      scene().free(entity(h, stmt));
    });

    // Transforms (rows 131-148), the operations of Part 0 §6.1.
    def('position_entity', 'idddit', function (h, x, y, z, global, stmt) {
      const g = scene();
      const rec = entity(h, stmt);
      const obj = rec.obj;
      if (global !== 0 && obj.parent !== g.scene) obj.position.copy(g.toLocal(obj.parent, x, y, z));
      else obj.position.set(x, y, z);
      moved(rec);
    });
    def('move_entity', 'idddt', function (h, x, y, z, stmt) {
      const rec = entity(h, stmt);
      rec.obj.translateX(x);
      rec.obj.translateY(y);
      rec.obj.translateZ(z);
      moved(rec);
    });
    def('translate_entity', 'idddt', function (h, x, y, z, stmt) {
      const rec = entity(h, stmt);
      rec.obj.position.x += x;
      rec.obj.position.y += y;
      rec.obj.position.z += z;
      moved(rec);
    });
    def('rotate_entity', 'idddt', function (h, p, y, r, stmt) {
      const rec = entity(h, stmt);
      rec.obj.rotation.set(p * D2R, y * D2R, r * D2R);
      moved(rec);
    });
    def('turn_entity', 'idddt', function (h, p, y, r, stmt) {
      const rec = entity(h, stmt);
      scene().turn(rec.obj, p * D2R, y * D2R, r * D2R);
      moved(rec);
    });
    def('scale_entity', 'idddt', function (h, x, y, z, stmt) {
      const rec = entity(h, stmt);
      rec.obj.scale.set(x, y, z);
      moved(rec);
    });
    def('point_entity', 'iit', function (h, target, stmt) {
      const g = scene();
      const rec = entity(h, stmt);
      const e = g.worldOf(entity(target, stmt).obj);
      const x = e[12];
      const y = e[13];
      const z = e[14];
      g.lookAt(rec.obj, x, y, z);
      moved(rec);
    });
    def('look_at', 'idddt', function (h, x, y, z, stmt) {
      const rec = entity(h, stmt);
      scene().lookAt(rec.obj, x, y, z);
      moved(rec);
    });
    def('entity_parent', 'iiit', function (h, parent, keep, stmt) {
      const g = scene();
      const rec = entity(h, stmt);
      const p = parent === 0 ? null : entity(parent, stmt);
      if (p && g.contains(rec.obj, p.obj)) fail(5, stmt);
      const to = p ? p.obj : g.scene;
      if (keep !== 0) to.attach(rec.obj);
      else to.add(rec.obj);
      moved(rec);
    });
    def('show_entity', 'it', function (h, stmt) {
      entity(h, stmt).obj.visible = true;
    });
    def('hide_entity', 'it', function (h, stmt) {
      entity(h, stmt).obj.visible = false;
    });
    function coord(h, global, stmt, axis) {
      const rec = entity(h, stmt);
      if (global !== 0) return scene().worldOf(rec.obj)[12 + axis];
      const p = rec.obj.position;
      return axis === 0 ? p.x : axis === 1 ? p.y : p.z;
    }
    def('entity_x', 'iit', function (h, global, stmt) {
      return coord(h, global, stmt, 0);
    });
    def('entity_y', 'iit', function (h, global, stmt) {
      return coord(h, global, stmt, 1);
    });
    def('entity_z', 'iit', function (h, global, stmt) {
      return coord(h, global, stmt, 2);
    });
    def('entity_pitch', 'it', function (h, stmt) {
      return entity(h, stmt).obj.rotation.x * R2D;
    });
    def('entity_yaw', 'it', function (h, stmt) {
      return entity(h, stmt).obj.rotation.y * R2D;
    });
    def('entity_roll', 'it', function (h, stmt) {
      return entity(h, stmt).obj.rotation.z * R2D;
    });
    def('entity_distance', 'iit', function (a, b, stmt) {
      const g = scene();
      const ra = entity(a, stmt);
      const rb = entity(b, stmt);
      const ea = g.worldOf(ra.obj);
      const ax = ea[12];
      const ay = ea[13];
      const az = ea[14];
      const eb = g.worldOf(rb.obj);
      const dx = ax - eb[12];
      const dy = ay - eb[13];
      const dz = az - eb[14];
      return Math.sqrt(dx * dx + dy * dy + dz * dz);
    });

    // Look (rows 149-157): every mesh material below the entity, copied on first write (§5.1).
    def('entity_pickable', 'iit', function (h, on, stmt) {
      entity(h, stmt).pickable = on !== 0;
    });
    def('entity_color', 'iit', function (h, color, stmt) {
      scene().materials(entity(h, stmt), function (m) {
        if (m.color) m.color.setHex(color & RGB_MASK);
      });
    });
    def('entity_pbr', 'iddt', function (h, metalness, roughness, stmt) {
      const rec = entity(h, stmt);
      if (!(metalness >= 0 && metalness <= 1 && roughness >= 0 && roughness <= 1)) fail(5, stmt);
      scene().materials(rec, function (m) {
        if ('metalness' in m) {
          m.metalness = metalness;
          m.roughness = roughness;
        }
      });
    });
    def('entity_emissive', 'iidt', function (h, color, intensity, stmt) {
      const rec = entity(h, stmt);
      if (!(intensity >= 0)) fail(5, stmt);
      scene().materials(rec, function (m) {
        if (m.emissive) {
          m.emissive.setHex(color & RGB_MASK);
          m.emissiveIntensity = intensity;
        }
      });
    });
    def('entity_alpha', 'idt', function (h, alpha, stmt) {
      const rec = entity(h, stmt);
      if (!(alpha >= 0 && alpha <= 1)) fail(5, stmt);
      scene().materials(rec, function (m) {
        m.opacity = alpha;
        if (m.transparent !== alpha < 1) {
          m.transparent = alpha < 1;
          m.needsUpdate = true;
        }
      });
    });
    def('entity_wireframe', 'iit', function (h, on, stmt) {
      scene().materials(entity(h, stmt), function (m) {
        m.wireframe = on !== 0;
      });
    });
    def('entity_flat', 'iit', function (h, on, stmt) {
      scene().materials(entity(h, stmt), function (m) {
        m.flatShading = on !== 0;
        m.needsUpdate = true;
      });
    });
    def('entity_shadow', 'iiit', function (h, cast, receive, stmt) {
      scene().meshes(entity(h, stmt), function (mesh) {
        mesh.castShadow = cast !== 0;
        mesh.receiveShadow = receive !== 0;
      });
    });
    def('entity_texture', 'iist', function (h, tex, slot, stmt) {
      const g = scene();
      const rec = entity(h, stmt);
      const prop = SLOTS.get(slot.toLowerCase());
      const t = tex === 0 ? null : g.textures.get(tex);
      if (prop === undefined || t === undefined) fail(5, stmt);
      g.materials(rec, function (m) {
        m[prop] = t ? t.tex : null;
        if (prop === 'map') m.alphaTest = t && t.alpha ? 0.5 : 0;
        m.needsUpdate = true;
      });
    });

    // Textures (rows 158-161).
    def('load_texture', 'st', function (path, stmt) {
      if (!R.validAssetPath(path)) fail(52, stmt);
      host.pending = { kind: 'asset', type: 'texture', path: path, stmt: stmt };
      return 1;
    });
    def('create_texture', 'it', function (img, stmt) {
      const g = scene();
      const im = host.gfx ? host.gfx.images.get(img) : undefined;
      if (!im) fail(5, stmt);
      g.textureRoom(stmt);
      if (g.model) return g.addTexture(null, im.w, im.h, false);
      const px = g.imageRGBA(im);
      return g.addTexture(R.g3dAssets.textureFromRGBA(im.w, im.h, px.rgba), im.w, im.h, px.alpha);
    });
    def('texture_repeat', 'iddt', function (tex, u, v, stmt) {
      const g = scene();
      const t = g.textures.get(tex);
      if (!t || !(u > 0 && v > 0)) fail(5, stmt);
      g.repeat(t, u, v);
    });
    def('free_texture', 'it', function (tex, stmt) {
      const g = scene();
      const t = g.textures.get(tex);
      if (!t) fail(5, stmt);
      g.freeTexture(t);
    });

    // Lights (rows 162-166).
    def('create_light', 'sidt', function (kind, color, intensity, stmt) {
      const g = scene();
      const k = kind.toLowerCase();
      const fallback = LIGHT_DEFAULTS.get(k);
      if (fallback === undefined || (!(intensity >= 0) && intensity !== -1)) fail(5, stmt);
      g.room(stmt);
      const rec = g.register('light', g.light(k, color, intensity === -1 ? fallback : intensity), g.scene);
      rec.light = k;
      return rec.h;
    });
    def('light_color', 'iidit', function (h, color, intensity, ground, stmt) {
      const rec = entity(h, stmt, LIGHT);
      if (!(intensity >= 0)) fail(5, stmt);
      if (!rec.obj.isLight) return;
      rec.obj.color.setHex(color & RGB_MASK);
      rec.obj.intensity = intensity;
      if (rec.light === 'hemisphere') rec.obj.groundColor.setHex(ground & RGB_MASK);
    });
    def('light_range', 'idt', function (h, distance, stmt) {
      const rec = entity(h, stmt, LIGHT);
      if ((rec.light !== 'point' && rec.light !== 'spot') || !(distance >= 0)) fail(5, stmt);
      if (rec.obj.isLight) rec.obj.distance = distance;
    });
    def('light_cone', 'iddt', function (h, angle, penumbra, stmt) {
      const rec = entity(h, stmt, LIGHT);
      if (rec.light !== 'spot' || !(angle > 0 && angle <= 90) || !(penumbra >= 0 && penumbra <= 1)) fail(5, stmt);
      if (!rec.obj.isLight) return;
      rec.obj.angle = angle * D2R;
      rec.obj.penumbra = penumbra;
    });
    def('light_shadow', 'iiidt', function (h, on, size, range, stmt) {
      const rec = entity(h, stmt, LIGHT);
      if (rec.light === 'ambient' || rec.light === 'hemisphere' || !(size >= 256 && size <= 4096 && (size & (size - 1)) === 0)) fail(5, stmt);
      scene().shadow(rec, on, size, range);
    });

    // Particles, points and animation (rows 167-175).
    def('create_emitter', 'iit', function (max, tex, stmt) {
      const g = scene();
      const t = tex === 0 ? null : g.textures.get(tex);
      if (!(max >= 1 && max <= 20000) || t === undefined) fail(5, stmt);
      g.room(stmt);
      const rec = g.register('emitter', g.model ? g.pivot() : R.g3dFx.createEmitter(max, t ? t.tex : null), g.scene);
      rec.emitter = { max: max, rate: 0, life: 1, speed: 1, spread: 0, gx: 0, gy: 0, gz: 0, startColor: 0xffffff, endColor: 0xffffff, startSize: 0.1, endSize: 0.1 };
      return rec.h;
    });
    def('emitter_rate', 'iddt', function (h, rate, life, stmt) {
      const rec = entity(h, stmt, EMITTER);
      if (!(rate >= 0 && life > 0)) fail(5, stmt);
      rec.emitter.rate = rate;
      rec.emitter.life = life;
      if (!scene().model) R.g3dFx.configure(rec, 'rate', [rate, life]);
    });
    def('emitter_motion', 'idddddt', function (h, speed, spread, gx, gy, gz, stmt) {
      const rec = entity(h, stmt, EMITTER);
      if (!(spread >= 0 && spread <= 180)) fail(5, stmt);
      const e = rec.emitter;
      e.speed = speed;
      e.spread = spread;
      e.gx = gx;
      e.gy = gy;
      e.gz = gz;
      if (!scene().model) R.g3dFx.configure(rec, 'motion', [speed, spread, gx, gy, gz]);
    });
    def('emitter_look', 'iiiddt', function (h, startColor, endColor, startSize, endSize, stmt) {
      const rec = entity(h, stmt, EMITTER);
      if (!(startSize >= 0 && endSize >= 0)) fail(5, stmt);
      const e = rec.emitter;
      e.startColor = startColor & RGB_MASK;
      e.endColor = endColor & RGB_MASK;
      e.startSize = startSize;
      e.endSize = endSize;
      if (!scene().model) R.g3dFx.configure(rec, 'look', [e.startColor, e.endColor, startSize, endSize]);
    });
    def('emit_burst', 'iit', function (h, count, stmt) {
      const rec = entity(h, stmt, EMITTER);
      if (count < 0) fail(5, stmt);
      if (!scene().model) R.g3dFx.burst(rec, count);
    });
    def('create_points', 'dt', function (size, stmt) {
      const g = scene();
      if (!(size > 0)) fail(5, stmt);
      g.room(stmt);
      return addTop('points', g.model ? g.pivot() : R.g3dFx.createPoints(size));
    });
    def('add_point', 'idddit', function (h, x, y, z, color, stmt) {
      const rec = entity(h, stmt, POINTS);
      if (rec.points >= POINTS_MAX) fail(7, stmt);
      if (!scene().model) R.g3dFx.addPoint(rec, x, y, z, color & RGB_MASK);
      rec.points++;
    });
    def('animate', 'iidt', function (h, clip, speed, stmt) {
      const rec = entity(h, stmt);
      if (clip < -1) fail(5, stmt);
      const g = scene();
      if (!g.model) R.g3dAssets.animate(g, rec, clip, speed);
    });
    def('animation_count', 'it', function (h, stmt) {
      const rec = entity(h, stmt);
      return scene().model ? 0 : R.g3dAssets.clipCount(rec);
    });
  }

  R.modules.gfx3d = installG3d;
})();
```

- [ ] **Step 7: Put `gfx3d.js` under the line budget**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  path.join(RUNTIME_DIR, 'gfx3d-scene.js'),
```
New:
```js
  path.join(RUNTIME_DIR, 'gfx3d-scene.js'),
  path.join(RUNTIME_DIR, 'gfx3d.js'),
```

- [ ] **Step 8: Add the debug-map module**

Edit: `internal/wasbas/codegen/debugmap.go`
Old:
```go
// modules lists the JS host modules in a fixed order (P3 Part 0 section 4.4):
// "core" always, then "console", "gfx2d", "input", "audio", "qb-screen" and
// "storage" (P4c) for the JSFiles of the emitted imports.
func (g *gen) modules() []string {
	used := map[string]bool{}
	for _, ii := range g.imports {
		if imp, ok := host.Lookup(ii.name); ok {
			used[imp.JSFile] = true
		}
	}
	out := []string{"core"}
	for _, m := range []string{"console", "gfx2d", "input", "audio", "qb-screen", "storage"} {
```
New:
```go
// modules lists the JS host modules in a fixed order (P3 Part 0 section 4.4):
// "core" always, then "console", "gfx2d", "input", "audio", "qb-screen",
// "storage" (P4c) and "gfx3d" (P6) for the JSFiles of the emitted imports.
func (g *gen) modules() []string {
	used := map[string]bool{}
	for _, ii := range g.imports {
		if imp, ok := host.Lookup(ii.name); ok {
			used[imp.JSFile] = true
		}
	}
	out := []string{"core"}
	for _, m := range []string{"console", "gfx2d", "input", "audio", "qb-screen", "storage", "gfx3d"} {
```

- [ ] **Step 9: Run the scoped tests**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host -count=1 && GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/codegen -run '(?i)(modules|debugmap)' -count=1
```
Expected: `ok  	aurago/internal/wasbas/host` (the `TestJSSyncImports` log counts 83 more imports) and `ok  	aurago/internal/wasbas/codegen`.

```bash
node --check ui/js/wasbas/runtime/gfx3d.js && npm run test:wasbas
```
Expected: the check prints nothing. The suite is green. The line-budget report lists `gfx3d.js` under 1,100 lines. No program imports `wb_g3d` yet, so no case loads the file.

```bash
gofmt -l internal/wasbas && GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go vet ./internal/wasbas/host ./internal/wasbas/codegen
```
Expected: no output.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wb_g3d rows and the gfx3d.js module" -- internal/wasbas/host/registry.go internal/wasbas/host/host_test.go internal/wasbas/host/p6rows_test.go internal/wasbas/host/js_sync_test.go internal/wasbas/codegen/debugmap.go ui/js/wasbas/runtime/gfx3d.js scripts/test-wasbas.mjs
```
Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report); the commit names seven paths.

### Task B2: Physics and positional sound rows, `physics.js`, the `audio.js` defs

**Files:**
- Modify: `internal/wasbas/host/registry.go`
- Modify: `internal/wasbas/host/host_test.go`
- Modify: `internal/wasbas/host/p6rows_test.go`
- Modify: `internal/wasbas/host/js_sync_test.go`
- Modify: `internal/wasbas/codegen/debugmap.go`
- Create: `ui/js/wasbas/runtime/physics.js`
- Modify: `ui/js/wasbas/runtime/audio.js`
- Modify: `scripts/test-wasbas.mjs`
- Test: `internal/wasbas/host/p6rows_test.go`, `internal/wasbas/host/js_sync_test.go`

Minimal tests (§13 B2):
- `TestP6Rows` grows to rows 176–193;
- `TestJSSyncImports` gets the pair `{"wb_phys", "physics.js"}`;
- the two `wb_snd` rows are checked by the existing `{"wb_snd", "audio.js"}` pair.

The defs first run in B7's conformance cases.

**Breaks and fixes:** `TestRegistryTable` (`host_test.go:12-13`) and `TestIoRows` (`:135-136`) pin 176 rows after B1b. This task moves both pins to 194.

- [ ] **Step 1: Impact check for the edited symbols**

Run each call on its own.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Registry" --direction upstream --repo .
```
Expected: as in B1b. Rows are only appended, so no index moves. On HIGH or CRITICAL for the `internal/wasbas/host/registry.go` entry, stop and report. On UNKNOWN, confirm with `git grep -n "Registry\[" -- internal/wasbas`: only reads through `Idx*` constants and `h.Registry` should appear.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "modules" --direction upstream --repo .
```
Expected: `modules` is ambiguous (§14). Judge only `(*gen).modules` in `internal/wasbas/codegen/debugmap.go`. On HIGH or CRITICAL for it, stop and report. On UNKNOWN, confirm with `git grep -n "\.modules()" -- internal/wasbas/codegen`: one call site.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "installAudio" --direction upstream --repo .
```
Expected: `installAudio` in `ui/js/wasbas/runtime/audio.js`, reached only through `R.modules.audio`, which `createHost` calls. This is a dynamic call, so UNKNOWN is likely. Confirm with:

```bash
git grep -n "installAudio" -- ui/js/wasbas
```
Expected: the definition and `R.modules.audio = installAudio;` in `audio.js` only.

```bash
for s in jsImportFiles TestRegistryTable TestIoRows TestP6Rows; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: test-only symbols in `internal/wasbas/host/*_test.go`, with no production callers (LOW or UNKNOWN). On HIGH or CRITICAL, stop and report.

- [ ] **Step 2: Write the failing tests**

Edit: `internal/wasbas/host/p6rows_test.go`
Old:
```go
	"emitter_look:iiiddt emit_burst:iit create_points:dt:i add_point:idddit animate:iidt animation_count:it:i"
```
New:
```go
	"emitter_look:iiiddt emit_burst:iit create_points:dt:i add_point:idddit animate:iidt animation_count:it:i"

// p6Phys and p6Snd list the wb_phys rows (indexes 176..191) and the
// positional wb_snd rows (192..193) of P6 Part 0 sections 5.2 and 5.3.
const p6Phys = "gravity:ddd add_body:issdt remove_body:it body_material:iddt body_damping:iddt apply_impulse:idddt " +
	"set_velocity:idddt velocity_x:it:d velocity_y:it:d velocity_z:it:d body_sleeping:it:i step:d collision_count::i " +
	"collision_a:it:i collision_b:it:i collision_speed:it:d"

const p6Snd = "emit_sound:iiddit sound_listener:it"
```

Edit: `internal/wasbas/host/p6rows_test.go`
Old:
```go
	checkP6Rows(t, IdxG3dRenderWorld, g3d, "wb_g3d", "gfx3d.js")
}
```
New:
```go
	checkP6Rows(t, IdxG3dRenderWorld, g3d, "wb_g3d", "gfx3d.js")
	phys, snd := strings.Fields(p6Phys), strings.Fields(p6Snd)
	if IdxPhysGravity != 176 || IdxPhysCollisionSpeed != 191 || IdxSndEmitSound != 192 || IdxSndSoundListener != 193 || len(phys) != 16 || len(snd) != 2 {
		t.Fatalf("IdxPhysGravity %d, IdxPhysCollisionSpeed %d, IdxSndEmitSound %d, IdxSndSoundListener %d; want 176, 191, 192 and 193",
			IdxPhysGravity, IdxPhysCollisionSpeed, IdxSndEmitSound, IdxSndSoundListener)
	}
	checkP6Rows(t, IdxPhysGravity, phys, "wb_phys", "physics.js")
	checkP6Rows(t, IdxSndEmitSound, snd, "wb_snd", "audio.js")
}
```

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
	if len(Registry) != 176 {
		t.Fatalf("Registry has %d rows, want 176", len(Registry))
```
New:
```go
	if len(Registry) != 194 {
		t.Fatalf("Registry has %d rows, want 194", len(Registry))
```

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
	if IdxIoOpen != 80 || IdxIoDeleteData != 92 || len(Registry) != 176 || len(want) != 13 {
		t.Fatalf("IdxIoOpen %d, IdxIoDeleteData %d, %d rows; want 80, 92 and 176", IdxIoOpen, IdxIoDeleteData, len(Registry))
```
New:
```go
	if IdxIoOpen != 80 || IdxIoDeleteData != 92 || len(Registry) != 194 || len(want) != 13 {
		t.Fatalf("IdxIoOpen %d, IdxIoDeleteData %d, %d rows; want 80, 92 and 194", IdxIoOpen, IdxIoDeleteData, len(Registry))
```

Edit: `internal/wasbas/host/js_sync_test.go`
Old:
```go
	{"wb_g3d", "gfx3d.js"},
}
```
New:
```go
	{"wb_g3d", "gfx3d.js"},
	{"wb_phys", "physics.js"},
}
```

- [ ] **Step 3: Run them and watch them fail**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host -count=1
```
Expected: FAIL (build), with `undefined: IdxPhysGravity`, `IdxPhysCollisionSpeed`, `IdxSndEmitSound` and `IdxSndSoundListener`.

- [ ] **Step 4: Add the 18 rows**

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	{Module: "wb_g3d", Name: "animation_count", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "AnimationCount(entity): the clips of a loaded model (model: 0); 5h"},
}
```
New:
```go
	{Module: "wb_g3d", Name: "animation_count", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "AnimationCount(entity): the clips of a loaded model (model: 0); 5h"},
	// P6 physics rows (P6 Part 0 section 5.2), indexes 176..191: module wb_phys in physics.js. The model and the
	// Node model mode record the bodies and never simulate (section 6.3). "no body": the live entity has no body.
	{Module: "wb_phys", Name: "gravity", Params: []ValType{VF64, VF64, VF64}, JSFile: "physics.js", Phase: 6, Doc: "PhysicsGravity x, y, z (default 0, -9.81, 0)"},
	{Module: "wb_phys", Name: "add_body", Params: []ValType{VI32, VStr, VStr, VF64, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "AddBody entity, kind, shape, mass; 5h, 5 kind, shape, a second body, a parent, a dynamic mesh, mass <= 0 or a shapeless entity"},
	{Module: "wb_phys", Name: "remove_body", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "RemoveBody entity; 5h, 5 no body"},
	{Module: "wb_phys", Name: "body_material", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "BodyMaterial entity, friction, bounce; 5h, 5 no body, 5 < 0"},
	{Module: "wb_phys", Name: "body_damping", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "BodyDamping entity, linear, angular; 5h, 5 no body, 5 < 0"},
	{Module: "wb_phys", Name: "apply_impulse", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "ApplyImpulse entity, x, y, z at the centre (model: no effect); 5h, 5 no body"},
	{Module: "wb_phys", Name: "set_velocity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "SetVelocity entity, x, y, z (model: stored); 5h, 5 no body"},
	{Module: "wb_phys", Name: "velocity_x", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "VelocityX(entity) (model: the stored value); 5h, 5 no body"},
	{Module: "wb_phys", Name: "velocity_y", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "VelocityY(entity) (model: the stored value); 5h, 5 no body"},
	{Module: "wb_phys", Name: "velocity_z", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "VelocityZ(entity) (model: the stored value); 5h, 5 no body"},
	{Module: "wb_phys", Name: "body_sleeping", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "BodySleeping(entity): -1 when the body rests (model: 0); 5h, 5 no body"},
	{Module: "wb_phys", Name: "step", Params: []ValType{VF64}, JSFile: "physics.js", Phase: 6, Doc: "PhysicsStep dt (-1 = DeltaTime; model: no effect)"},
	{Module: "wb_phys", Name: "collision_count", Results: []ValType{VI32}, JSFile: "physics.js", Phase: 6, Doc: "CollisionCount(): contacts that started in the last PhysicsStep (model: 0)"},
	{Module: "wb_phys", Name: "collision_a", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "CollisionA(index): the first entity of a contact; 9 index"},
	{Module: "wb_phys", Name: "collision_b", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "CollisionB(index): the second entity of a contact; 9 index"},
	{Module: "wb_phys", Name: "collision_speed", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "CollisionSpeed(index): the closing speed of a contact; 9 index"},
	// P6 positional sound rows (P6 Part 0 section 5.3), indexes 192..193: module wb_snd in audio.js.
	{Module: "wb_snd", Name: "emit_sound", Params: []ValType{VI32, VI32, VF64, VF64, VI32, VI32}, Stmt: true, JSFile: "audio.js", Phase: 6, Doc: "EmitSound sound, entity, volume, pitch, looped: a voice at the entity; 5 unknown sound, 5h"},
	{Module: "wb_snd", Name: "sound_listener", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "audio.js", Phase: 6, Doc: "SoundListener entity (0 = the render camera); 5h"},
}
```

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	IdxG3dAnimate
	IdxG3dAnimationCount
)
```
New:
```go
	IdxG3dAnimate
	IdxG3dAnimationCount
)

// Registry indexes of the P6 physics and positional sound imports (P6 Part 0
// sections 5.2 and 5.3), in row order.
const (
	IdxPhysGravity = 176 + iota
	IdxPhysAddBody
	IdxPhysRemoveBody
	IdxPhysBodyMaterial
	IdxPhysBodyDamping
	IdxPhysApplyImpulse
	IdxPhysSetVelocity
	IdxPhysVelocityX
	IdxPhysVelocityY
	IdxPhysVelocityZ
	IdxPhysBodySleeping
	IdxPhysStep
	IdxPhysCollisionCount
	IdxPhysCollisionA
	IdxPhysCollisionB
	IdxPhysCollisionSpeed
	IdxSndEmitSound
	IdxSndSoundListener
)
```

- [ ] **Step 5: Run the host tests: rows green, JS sync red**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host -count=1
```
Expected:
- `TestRegistryTable`, `TestIoRows` and `TestP6Rows` pass.
- `TestJSSyncImports` fails because `ui/js/wasbas/runtime/physics.js` cannot be read.
- It also reports `emit_sound` and `sound_listener` as rows without a def in `audio.js`.

- [ ] **Step 6: Create `physics.js`**

File: `ui/js/wasbas/runtime/physics.js`
```js
// WasBas physics module wb_phys (P6 Part 0 §5.2). Classic script, loaded on demand after gfx3d.js: the 16 imports of
// module "wb_phys" and host.phys (P6 Part B contract B.6). Every mode records the bodies; the model mode
// (host.g3dModel, Part 0 §6.3) stores velocities and never simulates. Part D1 replaces the body of createSim with the
// Rapier world of Part 0 §8.1; until then the real mode records the bodies as the model does.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const KINDS = new Set(['dynamic', 'static', 'kinematic']);
  const SHAPES = new Set(['box', 'sphere', 'capsule', 'cylinder', 'cone', 'hull', 'mesh']);
  // SHAPED are the entity kinds with geometry for a collider; a pivot, camera, light, emitter or point cloud has none.
  const SHAPED = new Set(['mesh', 'built', 'model']);

  function fail(n, stmt) {
    throw new R.WasBasRuntimeError(n, stmt);
  }

  // createSim returns the simulation of host.phys p (contract B.6), or null for none. D1 replaces this body.
  function createSim(host, p) {
    return null;
  }

  function installPhysics(host) {
    const p = {
      gravity: { x: 0, y: -9.81, z: 0 },
      bodies: new Map(),
      collisions: [],
      sim: null,
      // moved: a transform setter of gfx3d.js changed rec; the simulation moves its body.
      moved: function (rec) {
        const b = p.bodies.get(rec.h);
        if (b && p.sim) p.sim.moved(rec, b);
      },
      // entityFreed: the scene freed handle h, so its body goes too.
      entityFreed: function (h) {
        const b = p.bodies.get(h);
        if (!b) return;
        if (p.sim) p.sim.remove(b);
        p.bodies.delete(h);
      },
    };
    host.phys = p;
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_phys', name, sig, fn);
    };

    // sim is the simulation, created on the first call that needs it (Part 0 §8.1); null in model mode.
    function sim() {
      if (host.g3dModel) return null;
      if (!p.sim) p.sim = createSim(host, p);
      return p.sim;
    }

    // body returns the body of the live entity h, or raises 5 at stmt (5h or no body). host.g3d is never created here.
    function body(h, stmt) {
      const b = host.g3d && host.g3d.entities.has(h) ? p.bodies.get(h) : undefined;
      if (!b) fail(5, stmt);
      return b;
    }

    // collision returns contact i of the last PhysicsStep, or raises 9 (the model has none).
    function collision(i, stmt) {
      if (!(i >= 0 && i < p.collisions.length)) fail(9, stmt);
      return p.collisions[i];
    }

    function velocity(h, stmt, axis) {
      const b = body(h, stmt);
      const w = sim();
      const v = w ? w.readVelocity(b) : { x: b.vx, y: b.vy, z: b.vz };
      return axis === 0 ? v.x : axis === 1 ? v.y : v.z;
    }

    def('gravity', 'ddd', function (x, y, z) {
      p.gravity = { x: x, y: y, z: z };
      const w = sim();
      if (w) w.gravity(x, y, z);
    });
    def('add_body', 'issdt', function (h, kind, shape, mass, stmt) {
      const g = host.g3d;
      const rec = g ? g.entities.get(h) : undefined;
      const k = kind.toLowerCase();
      const s = shape.toLowerCase();
      const bad = !rec || !KINDS.has(k) || !SHAPES.has(s) || p.bodies.has(h) || rec.obj.parent !== g.scene;
      if (bad || (k === 'dynamic' && s === 'mesh') || !(mass > 0) || !SHAPED.has(rec.kind)) fail(5, stmt);
      const b = { h: h, kind: k, shape: s, mass: mass, friction: 0.5, bounce: 0, linear: 0, angular: 0, vx: 0, vy: 0, vz: 0, handle: null };
      const w = sim();
      if (w) w.add(rec, b, stmt);
      p.bodies.set(h, b);
    });
    def('remove_body', 'it', function (h, stmt) {
      const b = body(h, stmt);
      const w = sim();
      if (w) w.remove(b);
      p.bodies.delete(h);
    });
    def('body_material', 'iddt', function (h, friction, bounce, stmt) {
      const b = body(h, stmt);
      if (!(friction >= 0 && bounce >= 0)) fail(5, stmt);
      b.friction = friction;
      b.bounce = bounce;
      const w = sim();
      if (w) w.material(b);
    });
    def('body_damping', 'iddt', function (h, linear, angular, stmt) {
      const b = body(h, stmt);
      if (!(linear >= 0 && angular >= 0)) fail(5, stmt);
      b.linear = linear;
      b.angular = angular;
      const w = sim();
      if (w) w.damping(b);
    });
    def('apply_impulse', 'idddt', function (h, x, y, z, stmt) {
      const b = body(h, stmt);
      const w = sim();
      if (w) w.impulse(b, x, y, z);
    });
    def('set_velocity', 'idddt', function (h, x, y, z, stmt) {
      const b = body(h, stmt);
      b.vx = x;
      b.vy = y;
      b.vz = z;
      const w = sim();
      if (w) w.velocity(b, x, y, z);
    });
    def('velocity_x', 'it', function (h, stmt) {
      return velocity(h, stmt, 0);
    });
    def('velocity_y', 'it', function (h, stmt) {
      return velocity(h, stmt, 1);
    });
    def('velocity_z', 'it', function (h, stmt) {
      return velocity(h, stmt, 2);
    });
    def('body_sleeping', 'it', function (h, stmt) {
      const b = body(h, stmt);
      const w = sim();
      return w && w.sleeping(b) ? -1 : 0;
    });
    def('step', 'd', function (dt) {
      const w = sim();
      if (w) w.step(dt < 0 ? (host.gfx ? host.gfx.dt : 1 / 60) : dt);
    });
    def('collision_count', '', function () {
      return p.collisions.length;
    });
    def('collision_a', 'it', function (i, stmt) {
      return collision(i, stmt).a;
    });
    def('collision_b', 'it', function (i, stmt) {
      return collision(i, stmt).b;
    });
    def('collision_speed', 'it', function (i, stmt) {
      return collision(i, stmt).speed;
    });
  }

  R.modules.physics = installPhysics;
})();
```

- [ ] **Step 7: Add the `audio.js` state and defs**

The Old texts below are the post-A2 file: `D:/dev-scratch/wasbas-p6-dry/ui/js/wasbas/runtime/audio.js` lines 59 and 118-122.

Edit: `ui/js/wasbas/runtime/audio.js`
Old:
```js
    const s = { sounds: sounds, nextSound: 1, used: false };
```
New:
```js
    const s = { sounds: sounds, nextSound: 1, used: false, listener: 0 };
```

Edit: `ui/js/wasbas/runtime/audio.js`
Old:
```js
    def('beep', '', function () {
      wake();
      if (dev) dev.tone(800, 250, 0);
    });
  }
```
New:
```js
    def('beep', '', function () {
      wake();
      if (dev) dev.tone(800, 250, 0);
    });

    // Positional voices (P6 Part 0 §5.3, Part B contract B.7). An entity is live while the 3D scene holds its handle;
    // host.g3d is never created here. D2 places the voices in RenderWorld through s.spatial.
    function liveEntity(h) {
      return !!host.g3d && host.g3d.entities.has(h);
    }
    // freeEntity stops the looping voices of a freed entity (called by gfx3d-scene.js; D2 adds dev.stopEntity).
    s.freeEntity = function (h) {
      if (dev && typeof dev.stopEntity === 'function') dev.stopEntity(h);
    };
    def('emit_sound', 'iiddit', function (snd, h, volume, pitch, looped, stmt) {
      const sound = sounds.get(snd);
      if (!sound || !liveEntity(h)) throw new R.WasBasRuntimeError(5, stmt);
      wake();
      if (dev) dev.play(sound.buffer, clampOr(volume, 0, 4, 1), 0, clampOr(pitch, 0.25, 4, 1), snd, { entity: h, loop: looped !== 0 });
    });
    def('sound_listener', 'it', function (h, stmt) {
      if (h !== 0 && !liveEntity(h)) throw new R.WasBasRuntimeError(5, stmt);
      s.listener = h;
    });
  }
```

- [ ] **Step 8: Add the debug-map module and the line budget**

Edit: `internal/wasbas/codegen/debugmap.go`
Old:
```go
// "storage" (P4c) and "gfx3d" (P6) for the JSFiles of the emitted imports.
```
New:
```go
// "storage" (P4c), "gfx3d" and "physics" (P6) for the JSFiles of the emitted imports.
```

Edit: `internal/wasbas/codegen/debugmap.go`
Old:
```go
	for _, m := range []string{"console", "gfx2d", "input", "audio", "qb-screen", "storage", "gfx3d"} {
```
New:
```go
	for _, m := range []string{"console", "gfx2d", "input", "audio", "qb-screen", "storage", "gfx3d", "physics"} {
```

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  path.join(RUNTIME_DIR, 'gfx3d.js'),
```
New:
```js
  path.join(RUNTIME_DIR, 'gfx3d.js'),
  path.join(RUNTIME_DIR, 'physics.js'),
```

- [ ] **Step 9: Run the scoped tests**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host -count=1 && GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/codegen -run '(?i)(modules|debugmap)' -count=1
```
Expected: `ok  	aurago/internal/wasbas/host` and `ok  	aurago/internal/wasbas/codegen`.

```bash
node --check ui/js/wasbas/runtime/physics.js && node --check ui/js/wasbas/runtime/audio.js && npm run test:wasbas
```
Expected: the two checks print nothing. The suite is green. The line-budget report includes `physics.js` and `audio.js`, both under 1,100 lines.

```bash
gofmt -l internal/wasbas && GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go vet ./internal/wasbas/host ./internal/wasbas/codegen
```
Expected: no output.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wb_phys and positional wb_snd rows, physics.js and the audio.js defs" -- internal/wasbas/host/registry.go internal/wasbas/host/host_test.go internal/wasbas/host/p6rows_test.go internal/wasbas/host/js_sync_test.go internal/wasbas/codegen/debugmap.go ui/js/wasbas/runtime/physics.js ui/js/wasbas/runtime/audio.js scripts/test-wasbas.mjs
```
Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report). The commit names eight paths.

### Task B3: The 101 builtins with English and German docs

**Files:**
- Create: `internal/wasbas/builtins/g3d.go`
- Create: `internal/wasbas/builtins/phys.go`
- Modify: `internal/wasbas/builtins/builtins.go`
- Modify: `internal/wasbas/builtins/builtins_test.go`
- Modify: `documentation/wasbas-manual/manual.json`
- Regenerate: the `ui/wasbas-manual/` text outputs that `--html-only` rewrites, at least `build.json`
- Test: `internal/wasbas/builtins/builtins_test.go`

Minimal tests (§13 B3):
- `TestTableOrder` with `p6Order`;
- `TestRegistryInvariants` with categories `3d` and `physics`, phase set {1, 3, 4, 6}, and Phase 6 host imports known;
- new `TestP6Bindings`: one builtin per Phase 6 row.

The existing `TestBuiltinBindings` (`lower/bindings_test.go`) cross-checks parameter types. `TestDocumentShape` (reference) still ends with `Erl`, because the new builtins go before `qbBuiltins`.

**Breaks and fixes:**
- `TestFresh` turns red when the reference changes, because `SourceHash` covers the builtins. This task rebuilds with `--html-only`.
- The new builtins have no handbook entries yet, so `manual.json` switches to `"coverage": "partial"` (§12). Part G sets it back to `complete`.

- [ ] **Step 1: Impact check for the edited symbols**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "collect" --direction upstream --repo .
```
Expected: `collect` is ambiguous (§14). Judge only `collect` in `internal/wasbas/builtins/builtins.go`; its one caller is `var All = collect()`. On HIGH or CRITICAL for it, stop and report. On UNKNOWN, confirm with:

```bash
git grep -n "collect()" -- internal/wasbas/builtins
```
Expected: `builtins.go: var All = collect()` and the definition only.

```bash
for s in TestTableOrder TestRegistryInvariants; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: test-only symbols in `internal/wasbas/builtins/builtins_test.go` (LOW or UNKNOWN). On HIGH or CRITICAL, stop and report.

- [ ] **Step 2: Write the failing tests**

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
// p4bOrder is the P4b part of the table order (Phase 4, builtins/qb.go).
```
New:
```go
// p6Order is the P6 part of the table order (Phase 6, builtins/g3d.go and
// builtins/phys.go): one builtin per row 93..193 of P6 Part 0 section 5.
const p6Order = "RenderWorld WorldClearColor WorldFog WorldFogDensity WorldSky WorldSun WorldEnvironment WorldShadows WorldExposure " +
	"WorldBloom ClearWorld CreateCamera CameraFOV CameraRange CameraOrtho CameraPick PickedEntity PickedX PickedY PickedZ " +
	"CameraProject ProjectedX ProjectedY CreatePivot CreateCube CreateSphere CreateCylinder CreateCone CreatePlane CreateTorus " +
	"CreateMesh AddVertex AddTriangle VertexColor LoadMesh FindChild CopyEntity FreeEntity PositionEntity MoveEntity " +
	"TranslateEntity RotateEntity TurnEntity ScaleEntity PointEntity LookAt EntityParent ShowEntity HideEntity EntityX EntityY " +
	"EntityZ EntityPitch EntityYaw EntityRoll EntityDistance EntityPickable EntityColor EntityPBR EntityEmissive EntityAlpha " +
	"EntityWireframe EntityFlat EntityShadow EntityTexture LoadTexture CreateTexture TextureRepeat FreeTexture CreateLight " +
	"LightColor LightRange LightCone LightShadow CreateEmitter EmitterRate EmitterMotion EmitterLook EmitBurst CreatePoints " +
	"AddPoint Animate AnimationCount PhysicsGravity AddBody RemoveBody BodyMaterial BodyDamping ApplyImpulse SetVelocity " +
	"VelocityX VelocityY VelocityZ BodySleeping PhysicsStep CollisionCount CollisionA CollisionB CollisionSpeed EmitSound " +
	"SoundListener"

// p4bOrder is the P4b part of the table order (Phase 4, builtins/qb.go).
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
	want := tableOrder + " " + p3Order() + " " + p4bOrder
```
New:
```go
	want := tableOrder + " " + p3Order() + " " + p6Order + " " + p4bOrder
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
	cats := map[string]bool{"string": true, "math": true, "console": true, "array": true, "data": true, "control": true, "constant": true, "graphics": true, "input": true, "sound": true, "storage": true}
```
New:
```go
	cats := map[string]bool{"string": true, "math": true, "console": true, "array": true, "data": true, "control": true, "constant": true, "graphics": true, "input": true, "sound": true, "storage": true, "3d": true, "physics": true}
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
		if imp.Phase == 3 || imp.Module == "wb_io" {
```
New:
```go
		if imp.Phase == 3 || imp.Phase == 6 || imp.Module == "wb_io" {
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
		if b.DocEN == "" || (b.Phase != 1 && b.Phase != 3 && b.Phase != 4) || !cats[b.Category] || len(b.Overloads) == 0 {
```
New:
```go
		if b.DocEN == "" || (b.Phase != 1 && b.Phase != 3 && b.Phase != 4 && b.Phase != 6) || !cats[b.Category] || len(b.Overloads) == 0 {
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
	if r := Lookup("Rect").Overloads[0]; len(r.Params) != 6 || r.Params[5].Type != types.TBoolean || r.Params[5].Default.I != -1 {
		t.Errorf("Rect = %+v", r)
	}
}
```
New:
```go
	if r := Lookup("Rect").Overloads[0]; len(r.Params) != 6 || r.Params[5].Type != types.TBoolean || r.Params[5].Default.I != -1 {
		t.Errorf("Rect = %+v", r)
	}
}

// TestP6Bindings checks the Phase 6 builtins of P6 Part 0 section 5: one
// builtin per Phase 6 row, in row order, each with one host overload whose
// Stmt, parameters, result and Suspends fit the row, the category of the row's
// module and a German doc.
func TestP6Bindings(t *testing.T) {
	var rows []host.Import
	for _, imp := range host.Registry {
		if imp.Phase == 6 {
			rows = append(rows, imp)
		}
	}
	cat := map[string]string{"wb_g3d": "3d", "wb_phys": "physics", "wb_snd": "sound"}
	n := 0
	for _, b := range All {
		if b.Phase != 6 {
			continue
		}
		if n >= len(rows) || len(b.Overloads) != 1 {
			t.Fatalf("%s: Phase 6 builtin %d has no row of its own or more than one overload", b.Name, n)
		}
		imp, o := rows[n], b.Overloads[0]
		n++
		want := len(o.Params)
		if imp.Stmt {
			want++
		}
		if o.Bind != BindHost || o.Target != imp.Module+"."+imp.Name || o.ErrCode || o.Stmt != imp.Stmt || len(imp.Params) != want ||
			(o.Result == types.TVoid) != (len(imp.Results) == 0) || b.Suspends != imp.Suspends || b.Category != cat[imp.Module] || b.DocDE == "" {
			t.Errorf("%s: %+v does not fit row %s.%s", b.Name, o, imp.Module, imp.Name)
		}
	}
	if n != 101 || len(rows) != 101 {
		t.Errorf("%d Phase 6 builtins and %d Phase 6 rows, want 101 each", n, len(rows))
	}
}
```

- [ ] **Step 3: Run them and watch them fail**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/builtins -run '(?i)(TestTableOrder|TestRegistryInvariants|TestP6Bindings)' -count=1
```
Expected:
- FAIL: `TestTableOrder` prints `All =` without the P6 names;
- `TestP6Bindings` reports `0 Phase 6 builtins and 101 Phase 6 rows, want 101 each`;
- `TestRegistryInvariants` passes.

- [ ] **Step 4: Write the 3D builtins**

File: `internal/wasbas/builtins/g3d.go`
```go
package builtins

import "aurago/internal/wasbas/types"

// p6 marks a P6 builtin (P6 Part 0 section 5) and sets its German doc.
func p6(b *Builtin, docDE string) *Builtin {
	b.Phase = 6
	b.DocDE = docDE
	return b
}

// p6s is p6 for a builtin whose import suspends (LoadMesh, LoadTexture).
func p6s(b *Builtin, docDE string) *Builtin {
	b.Suspends = true
	return p6(b, docDE)
}

// optArgS is optArg for a String default.
func optArgS(name, def string) Param {
	return Param{Name: name, Type: tStr, Optional: true, Default: &types.ConstValue{Type: tStr, S: def}}
}

// g3dOv is the overload of a wb_g3d row with a statement id; g3dRaw is the
// overload of a row without one.
func g3dOv(name string, result types.Type, params ...Param) Overload {
	return withStmt(ov(BindHost, "wb_g3d."+name, result, params...))
}

func g3dRaw(name string, result types.Type, params ...Param) Overload {
	return ov(BindHost, "wb_g3d."+name, result, params...)
}

// g3dBuiltins are the 3D builtins of P6 Part 0 section 5.1 (rows 93-175), in
// row order.
func g3dBuiltins() []*Builtin {
	e, cam, mesh := arg("entity", tI), arg("camera", tI), arg("mesh", tI)
	x, y, z := arg("x", tD), arg("y", tD), arg("z", tD)
	color, on := arg("color", tI), arg("on", tB)
	global, segments := optArg("global", tB, 0), optArg("segments", tI, 24)
	tex, light, em := arg("texture", tI), arg("light", tI), arg("emitter", tI)
	pitch, yaw, roll := arg("pitch", tD), arg("yaw", tD), arg("roll", tD)
	return []*Builtin{
		// World (rows 93-103).
		p6(sub("RenderWorld", "3d", "Draws the 3D world through a camera; camera 0 uses the newest camera.", nil,
			g3dOv("render_world", tV, optArg("camera", tI, 0))), "Zeichnet die 3D-Welt durch eine Kamera; Kamera 0 nimmt die neueste Kamera."),
		p6(sub("WorldClearColor", "3d", "Sets the background colour of the 3D world.", nil,
			g3dRaw("clear_color", tV, color)), "Setzt die Hintergrundfarbe der 3D-Welt."),
		p6(sub("WorldFog", "3d", "Fades the world into color between near and far metres; far 0 turns the fog off.", nil,
			g3dOv("fog", tV, color, arg("near", tD), arg("far", tD))), "Lässt die Welt zwischen near und far Metern in color verblassen; far 0 schaltet den Nebel aus."),
		p6(sub("WorldFogDensity", "3d", "Fades the world into color with exponential fog of the given density; 0 turns it off.", nil,
			g3dOv("fog_density", tV, color, arg("density", tD))), "Lässt die Welt mit exponentiellem Nebel der Dichte density in color verblassen; 0 schaltet ihn aus."),
		p6(sub("WorldSky", "3d", "Shows a gradient sky from the top over the horizon to the ground colour.", nil,
			g3dRaw("sky", tV, arg("top", tI), arg("horizon", tI), arg("ground", tI))), "Zeigt einen Verlaufshimmel von der Zenit- über die Horizont- bis zur Bodenfarbe."),
		p6(sub("WorldSun", "3d", "Shows a physical sky with the sun at elevation and azimuth degrees; turbidity 1-20 makes it hazier.", nil,
			g3dOv("sun", tV, arg("elevation", tD), arg("azimuth", tD), optArgF("turbidity", tD, 2))), "Zeigt einen physikalischen Himmel mit der Sonne bei elevation und azimuth Grad; turbidity 1-20 macht ihn dunstiger."),
		p6(sub("WorldEnvironment", "3d", "Sets how strongly the sky lights the world (0 or more).", nil,
			g3dOv("environment", tV, arg("intensity", tD))), "Setzt, wie stark der Himmel die Welt beleuchtet (0 oder mehr)."),
		p6(sub("WorldShadows", "3d", "Turns shadow maps on or off.", nil,
			g3dRaw("shadows", tV, on)), "Schaltet den Schattenwurf ein oder aus."),
		p6(sub("WorldExposure", "3d", "Sets the exposure of the tone mapping (above 0, default 1).", nil,
			g3dOv("exposure", tV, arg("exposure", tD))), "Setzt die Belichtung des Tone-Mappings (über 0, Standard 1)."),
		p6(sub("WorldBloom", "3d", "Makes bright parts glow; strength 0 turns bloom off and radius is 0-1.", nil,
			g3dOv("bloom", tV, arg("strength", tD), arg("radius", tD), arg("threshold", tD))), "Lässt helle Stellen leuchten; strength 0 schaltet Bloom aus, radius liegt bei 0-1."),
		p6(sub("ClearWorld", "3d", "Frees every entity and texture of the 3D world.", nil,
			g3dRaw("clear_world", tV)), "Gibt alle Entities und Texturen der 3D-Welt frei."),
		// Cameras, picking and projection (rows 104-115).
		p6(fn("CreateCamera", "3d", "Creates a perspective camera with a vertical view of fov degrees and returns its handle.", nil,
			g3dOv("create_camera", tI, optArgF("fov", tD, 60))), "Erzeugt eine Perspektivkamera mit fov Grad vertikalem Blickwinkel und gibt ihr Handle zurück."),
		p6(sub("CameraFOV", "3d", "Sets the vertical field of view of a camera (1-179 degrees).", nil,
			g3dOv("camera_fov", tV, cam, arg("fov", tD))), "Setzt den vertikalen Blickwinkel einer Kamera (1-179 Grad)."),
		p6(sub("CameraRange", "3d", "Sets the nearest and the farthest distance a camera draws.", nil,
			g3dOv("camera_range", tV, cam, arg("near", tD), arg("far", tD))), "Setzt den kleinsten und den größten Abstand, den eine Kamera zeichnet."),
		p6(sub("CameraOrtho", "3d", "Makes a camera orthographic with a view height of height metres; 0 makes it perspective again.", nil,
			g3dOv("camera_ortho", tV, cam, arg("height", tD))), "Macht eine Kamera orthografisch mit height Metern Bildhöhe; 0 macht sie wieder perspektivisch."),
		p6(fn("CameraPick", "3d", "Returns the entity under screen pixel x, y as a camera sees it, or 0.", nil,
			g3dOv("camera_pick", tI, cam, x, y)), "Gibt die Entity unter dem Bildschirmpunkt x, y aus Sicht einer Kamera zurück, sonst 0."),
		p6(fn("PickedEntity", "3d", "Returns the entity of the last CameraPick, or 0.", nil,
			g3dRaw("picked_entity", tI)), "Gibt die Entity des letzten CameraPick zurück, sonst 0."),
		p6(fn("PickedX", "3d", "Returns the world x of the point the last CameraPick hit.", nil,
			g3dRaw("picked_x", tD)), "Gibt die Welt-x-Koordinate des Punkts zurück, den der letzte CameraPick traf."),
		p6(fn("PickedY", "3d", "Returns the world y of the point the last CameraPick hit.", nil,
			g3dRaw("picked_y", tD)), "Gibt die Welt-y-Koordinate des Punkts zurück, den der letzte CameraPick traf."),
		p6(fn("PickedZ", "3d", "Returns the world z of the point the last CameraPick hit.", nil,
			g3dRaw("picked_z", tD)), "Gibt die Welt-z-Koordinate des Punkts zurück, den der letzte CameraPick traf."),
		p6(sub("CameraProject", "3d", "Projects the world point x, y, z onto the screen for ProjectedX and ProjectedY.", nil,
			g3dOv("camera_project", tV, cam, x, y, z)), "Projiziert den Weltpunkt x, y, z für ProjectedX und ProjectedY auf den Bildschirm."),
		p6(fn("ProjectedX", "3d", "Returns the screen x of the last CameraProject, or -1 when the point was behind the camera.", nil,
			g3dRaw("projected_x", tD)), "Gibt die Bildschirm-x-Koordinate des letzten CameraProject zurück, -1 für einen Punkt hinter der Kamera."),
		p6(fn("ProjectedY", "3d", "Returns the screen y of the last CameraProject, or -1 when the point was behind the camera.", nil,
			g3dRaw("projected_y", tD)), "Gibt die Bildschirm-y-Koordinate des letzten CameraProject zurück, -1 für einen Punkt hinter der Kamera."),
		// Primitives, built meshes, models (rows 116-130).
		p6(fn("CreatePivot", "3d", "Creates an empty entity that groups and moves other entities.", nil,
			g3dOv("create_pivot", tI)), "Erzeugt eine leere Entity, die andere Entities gruppiert und bewegt."),
		p6(fn("CreateCube", "3d", "Creates a cube with 1 m sides and returns its handle.", nil,
			g3dOv("create_cube", tI)), "Erzeugt einen Würfel mit 1 m Kantenlänge und gibt sein Handle zurück."),
		p6(fn("CreateSphere", "3d", "Creates a sphere 1 m across from segments segments (3-128).", nil,
			g3dOv("create_sphere", tI, segments)), "Erzeugt eine Kugel mit 1 m Durchmesser aus segments Segmenten (3-128)."),
		p6(fn("CreateCylinder", "3d", "Creates a cylinder 1 m high and 1 m across from segments segments (3-128).", nil,
			g3dOv("create_cylinder", tI, segments)), "Erzeugt einen Zylinder, 1 m hoch und 1 m breit, aus segments Segmenten (3-128)."),
		p6(fn("CreateCone", "3d", "Creates a cone 1 m high with a base 1 m across from segments segments (3-128).", nil,
			g3dOv("create_cone", tI, segments)), "Erzeugt einen Kegel, 1 m hoch mit 1 m breiter Grundfläche, aus segments Segmenten (3-128)."),
		p6(fn("CreatePlane", "3d", "Creates a 1 x 1 m plane in XZ facing up, with divisions squares per side.", nil,
			g3dOv("create_plane", tI, optArg("divisions", tI, 1))), "Erzeugt eine nach oben weisende 1 x 1 m große Fläche in XZ mit divisions Feldern pro Seite."),
		p6(fn("CreateTorus", "3d", "Creates a ring 1 m across whose tube is thickness (0-1) of the ring radius.", nil,
			g3dOv("create_torus", tI, optArgF("thickness", tD, 0.25), optArg("segments", tI, 32))), "Erzeugt einen Ring mit 1 m Durchmesser, dessen Rohr thickness (0-1) des Ringradius dick ist."),
		p6(fn("CreateMesh", "3d", "Creates an empty mesh for AddVertex and AddTriangle.", nil,
			g3dOv("create_mesh", tI)), "Erzeugt ein leeres Mesh für AddVertex und AddTriangle."),
		p6(fn("AddVertex", "3d", "Adds a vertex with texture coordinates u, v to a CreateMesh mesh and returns its index.", nil,
			g3dOv("add_vertex", tI, mesh, x, y, z, optArgF("u", tD, 0), optArgF("v", tD, 0))), "Fügt einem CreateMesh-Mesh einen Eckpunkt mit den Texturkoordinaten u, v hinzu und gibt seinen Index zurück."),
		p6(sub("AddTriangle", "3d", "Adds a triangle of three vertex indexes to a CreateMesh mesh.", nil,
			g3dOv("add_triangle", tV, mesh, arg("a", tI), arg("b", tI), arg("c", tI))), "Fügt einem CreateMesh-Mesh ein Dreieck aus drei Eckpunkt-Indizes hinzu."),
		p6(sub("VertexColor", "3d", "Sets the colour of one vertex of a CreateMesh mesh.", nil,
			g3dOv("vertex_color", tV, mesh, arg("index", tI), color)), "Setzt die Farbe eines Eckpunkts eines CreateMesh-Meshes."),
		p6s(fn("LoadMesh", "3d", "Loads a glb, gltf, obj or stl model from the project's assets folder and returns its handle.", nil,
			g3dOv("load_mesh", tI, arg("path", tStr))), "Lädt ein glb-, gltf-, obj- oder stl-Modell aus dem Asset-Ordner des Projekts und gibt sein Handle zurück."),
		p6(fn("FindChild", "3d", "Returns a handle for the named node below an entity, or 0.", nil,
			g3dOv("find_child", tI, e, arg("name", tStr))), "Gibt ein Handle für den benannten Knoten unterhalb einer Entity zurück, sonst 0."),
		p6(fn("CopyEntity", "3d", "Copies an entity with its children and returns the handle of the new top-level entity.", nil,
			g3dOv("copy_entity", tI, e)), "Kopiert eine Entity samt Kindern und gibt das Handle der neuen Entity auf oberster Ebene zurück."),
		p6(sub("FreeEntity", "3d", "Frees an entity with everything below it, its body and its looping sounds.", nil,
			g3dOv("free_entity", tV, e)), "Gibt eine Entity mit allem darunter, ihrem Körper und ihren Endlosklängen frei."),
		// Transforms (rows 131-148).
		p6(sub("PositionEntity", "3d", "Places an entity at x, y, z in its parent's space, or in the world when global is True.", nil,
			g3dOv("position_entity", tV, e, x, y, z, global)), "Setzt eine Entity im Raum ihres Elternteils auf x, y, z, mit global True in der Welt."),
		p6(sub("MoveEntity", "3d", "Moves an entity along its own axes.", nil,
			g3dOv("move_entity", tV, e, x, y, z)), "Bewegt eine Entity entlang ihrer eigenen Achsen."),
		p6(sub("TranslateEntity", "3d", "Moves an entity along its parent's axes.", nil,
			g3dOv("translate_entity", tV, e, x, y, z)), "Bewegt eine Entity entlang der Achsen ihres Elternteils."),
		p6(sub("RotateEntity", "3d", "Sets the rotation of an entity to pitch, yaw and roll degrees.", nil,
			g3dOv("rotate_entity", tV, e, pitch, yaw, roll)), "Setzt die Drehung einer Entity auf pitch, yaw und roll Grad."),
		p6(sub("TurnEntity", "3d", "Turns an entity by pitch, yaw and roll degrees from its current rotation.", nil,
			g3dOv("turn_entity", tV, e, pitch, yaw, roll)), "Dreht eine Entity von ihrer jetzigen Drehung aus um pitch, yaw und roll Grad weiter."),
		p6(sub("ScaleEntity", "3d", "Sets the scale of an entity along x, y and z.", nil,
			g3dOv("scale_entity", tV, e, x, y, z)), "Setzt die Skalierung einer Entity entlang x, y und z."),
		p6(sub("PointEntity", "3d", "Turns an entity so that its front (-Z) faces another entity.", nil,
			g3dOv("point_entity", tV, e, arg("target", tI))), "Dreht eine Entity so, dass ihre Vorderseite (-Z) zu einer anderen Entity zeigt."),
		p6(sub("LookAt", "3d", "Turns an entity so that its front (-Z) faces the world point x, y, z.", nil,
			g3dOv("look_at", tV, e, x, y, z)), "Dreht eine Entity so, dass ihre Vorderseite (-Z) zum Weltpunkt x, y, z zeigt."),
		p6(sub("EntityParent", "3d", "Attaches an entity to a parent (0 = the world); keepWorld keeps its place in the world.", nil,
			g3dOv("entity_parent", tV, e, arg("parent", tI), optArg("keepWorld", tB, -1))), "Hängt eine Entity an ein Elternteil (0 = die Welt); keepWorld behält ihren Platz in der Welt."),
		p6(sub("ShowEntity", "3d", "Shows a hidden entity again.", nil,
			g3dOv("show_entity", tV, e)), "Zeigt eine versteckte Entity wieder an."),
		p6(sub("HideEntity", "3d", "Hides an entity and everything below it.", nil,
			g3dOv("hide_entity", tV, e)), "Versteckt eine Entity und alles darunter."),
		p6(fn("EntityX", "3d", "Returns the x position of an entity, in the world when global is True.", nil,
			g3dOv("entity_x", tD, e, global)), "Gibt die x-Position einer Entity zurück, mit global True in der Welt."),
		p6(fn("EntityY", "3d", "Returns the y position of an entity, in the world when global is True.", nil,
			g3dOv("entity_y", tD, e, global)), "Gibt die y-Position einer Entity zurück, mit global True in der Welt."),
		p6(fn("EntityZ", "3d", "Returns the z position of an entity, in the world when global is True.", nil,
			g3dOv("entity_z", tD, e, global)), "Gibt die z-Position einer Entity zurück, mit global True in der Welt."),
		p6(fn("EntityPitch", "3d", "Returns the pitch of an entity in degrees.", nil,
			g3dOv("entity_pitch", tD, e)), "Gibt den Nickwinkel einer Entity in Grad zurück."),
		p6(fn("EntityYaw", "3d", "Returns the yaw of an entity in degrees.", nil,
			g3dOv("entity_yaw", tD, e)), "Gibt den Gierwinkel einer Entity in Grad zurück."),
		p6(fn("EntityRoll", "3d", "Returns the roll of an entity in degrees.", nil,
			g3dOv("entity_roll", tD, e)), "Gibt den Rollwinkel einer Entity in Grad zurück."),
		p6(fn("EntityDistance", "3d", "Returns the distance between two entities in the world.", nil,
			g3dOv("entity_distance", tD, arg("a", tI), arg("b", tI))), "Gibt den Abstand zweier Entities in der Welt zurück."),
		// Look (rows 149-157).
		p6(sub("EntityPickable", "3d", "Sets whether CameraPick can hit an entity.", nil,
			g3dOv("entity_pickable", tV, e, on)), "Legt fest, ob CameraPick eine Entity treffen kann."),
		p6(sub("EntityColor", "3d", "Sets the colour of an entity and of every mesh below it.", nil,
			g3dOv("entity_color", tV, e, color)), "Setzt die Farbe einer Entity und aller Meshes darunter."),
		p6(sub("EntityPBR", "3d", "Sets how metallic and how rough an entity looks (0-1 each).", nil,
			g3dOv("entity_pbr", tV, e, arg("metalness", tD), arg("roughness", tD))), "Setzt, wie metallisch und wie rau eine Entity wirkt (je 0-1)."),
		p6(sub("EntityEmissive", "3d", "Makes an entity glow in color with the given intensity.", nil,
			g3dOv("entity_emissive", tV, e, color, optArgF("intensity", tD, 1))), "Lässt eine Entity in color mit der Stärke intensity leuchten."),
		p6(sub("EntityAlpha", "3d", "Sets the opacity of an entity (0-1).", nil,
			g3dOv("entity_alpha", tV, e, arg("alpha", tD))), "Setzt die Deckkraft einer Entity (0-1)."),
		p6(sub("EntityWireframe", "3d", "Draws an entity as a wire frame or solid again.", nil,
			g3dOv("entity_wireframe", tV, e, on)), "Zeichnet eine Entity als Drahtgitter oder wieder massiv."),
		p6(sub("EntityFlat", "3d", "Shades an entity with flat facets or smoothly again.", nil,
			g3dOv("entity_flat", tV, e, on)), "Schattiert eine Entity mit flachen Facetten oder wieder glatt."),
		p6(sub("EntityShadow", "3d", "Sets whether an entity casts and receives shadows.", nil,
			g3dOv("entity_shadow", tV, e, arg("cast", tB), optArg("receive", tB, -1))), "Legt fest, ob eine Entity Schatten wirft und empfängt."),
		p6(sub("EntityTexture", "3d", "Puts a texture into slot color, emissive, normal, roughness or bump of an entity; texture 0 removes it.", nil,
			g3dOv("entity_texture", tV, e, tex, optArgS("slot", "color"))), "Legt eine Textur in den Slot color, emissive, normal, roughness oder bump einer Entity; Textur 0 entfernt sie."),
		// Textures (rows 158-161).
		p6s(fn("LoadTexture", "3d", "Loads an image file from the project's assets folder as a texture and returns its handle.", nil,
			g3dOv("load_texture", tI, arg("path", tStr))), "Lädt eine Bilddatei aus dem Asset-Ordner des Projekts als Textur und gibt ihr Handle zurück."),
		p6(fn("CreateTexture", "3d", "Creates a texture from a copy of an image's pixels and returns its handle.", nil,
			g3dOv("create_texture", tI, arg("image", tI))), "Erzeugt eine Textur aus einer Kopie der Pixel eines Bildes und gibt ihr Handle zurück."),
		p6(sub("TextureRepeat", "3d", "Repeats a texture u times across and v times down.", nil,
			g3dOv("texture_repeat", tV, tex, arg("u", tD), arg("v", tD))), "Wiederholt eine Textur u-mal in der Breite und v-mal in der Höhe."),
		p6(sub("FreeTexture", "3d", "Frees a texture; its handle becomes invalid.", nil,
			g3dOv("free_texture", tV, tex)), "Gibt eine Textur frei; ihr Handle wird ungültig."),
		// Lights (rows 162-166).
		p6(fn("CreateLight", "3d", "Creates an ambient, hemisphere, directional, point or spot light; intensity -1 uses the kind's default.", nil,
			g3dOv("create_light", tI, arg("kind", tStr), optArg("color", tI, 0xFFFFFF), optArgF("intensity", tD, -1))), "Erzeugt ein Licht der Art ambient, hemisphere, directional, point oder spot; intensity -1 nimmt den Standardwert der Art."),
		p6(sub("LightColor", "3d", "Sets the colour and intensity of a light; ground is the lower colour of a hemisphere light.", nil,
			g3dOv("light_color", tV, light, color, arg("intensity", tD), optArg("ground", tI, 0))), "Setzt Farbe und Stärke eines Lichts; ground ist die untere Farbe eines Hemisphärenlichts."),
		p6(sub("LightRange", "3d", "Sets how far a point or spot light reaches; 0 means without limit.", nil,
			g3dOv("light_range", tV, light, arg("distance", tD))), "Setzt, wie weit ein Punkt- oder Spotlicht reicht; 0 heißt unbegrenzt."),
		p6(sub("LightCone", "3d", "Sets the cone angle (up to 90 degrees) and the soft edge (0-1) of a spot light.", nil,
			g3dOv("light_cone", tV, light, arg("angle", tD), optArgF("penumbra", tD, 0.2))), "Setzt den Kegelwinkel (bis 90 Grad) und den weichen Rand (0-1) eines Spotlichts."),
		p6(sub("LightShadow", "3d", "Turns the shadows of a light on or off, with a shadow map of size pixels covering range metres.", nil,
			g3dOv("light_shadow", tV, light, on, optArg("size", tI, 1024), optArgF("range", tD, 20))), "Schaltet die Schatten eines Lichts mit einer Schattenkarte von size Pixeln für range Meter ein oder aus."),
		// Particles, points, animation (rows 167-175).
		p6(fn("CreateEmitter", "3d", "Creates a particle emitter for up to max particles and returns its handle.", nil,
			g3dOv("create_emitter", tI, arg("max", tI), optArg("texture", tI, 0))), "Erzeugt einen Partikel-Emitter für bis zu max Partikel und gibt sein Handle zurück."),
		p6(sub("EmitterRate", "3d", "Sets how many particles an emitter makes per second and how many seconds each one lives.", nil,
			g3dOv("emitter_rate", tV, em, arg("perSecond", tD), arg("life", tD))), "Setzt, wie viele Partikel ein Emitter pro Sekunde erzeugt und wie viele Sekunden jedes lebt."),
		p6(sub("EmitterMotion", "3d", "Sets the start speed, the spread angle and the gravity of an emitter's particles.", nil,
			g3dOv("emitter_motion", tV, em, arg("speed", tD), arg("spread", tD), arg("gx", tD), arg("gy", tD), arg("gz", tD))), "Setzt Startgeschwindigkeit, Streuwinkel und Schwerkraft der Partikel eines Emitters."),
		p6(sub("EmitterLook", "3d", "Sets how an emitter's particles change colour and size over their life.", nil,
			g3dOv("emitter_look", tV, em, arg("startColor", tI), arg("endColor", tI), arg("startSize", tD), arg("endSize", tD))), "Setzt, wie die Partikel eines Emitters im Lauf ihres Lebens Farbe und Größe ändern."),
		p6(sub("EmitBurst", "3d", "Makes an emitter release count particles at once.", nil,
			g3dOv("emit_burst", tV, em, arg("count", tI))), "Lässt einen Emitter count Partikel auf einmal ausstoßen."),
		p6(fn("CreatePoints", "3d", "Creates an empty point cloud with the given point size and returns its handle.", nil,
			g3dOv("create_points", tI, optArgF("size", tD, 1))), "Erzeugt eine leere Punktwolke mit der Punktgröße size und gibt ihr Handle zurück."),
		p6(sub("AddPoint", "3d", "Adds a coloured point to a point cloud.", nil,
			g3dOv("add_point", tV, arg("points", tI), x, y, z, color)), "Fügt einer Punktwolke einen farbigen Punkt hinzu."),
		p6(sub("Animate", "3d", "Plays an animation clip of a loaded model in a loop; clip -1 stops it.", nil,
			g3dOv("animate", tV, e, arg("clip", tI), optArgF("speed", tD, 1))), "Spielt einen Animationsclip eines geladenen Modells in Schleife ab; clip -1 hält ihn an."),
		p6(fn("AnimationCount", "3d", "Returns the number of animation clips of a loaded model.", nil,
			g3dOv("animation_count", tI, e)), "Gibt die Zahl der Animationsclips eines geladenen Modells zurück."),
	}
}
```

- [ ] **Step 5: Write the physics and positional sound builtins**

File: `internal/wasbas/builtins/phys.go`
```go
package builtins

import "aurago/internal/wasbas/types"

// physOv is the overload of a wb_phys row with a statement id; physRaw is the
// overload of a row without one.
func physOv(name string, result types.Type, params ...Param) Overload {
	return withStmt(ov(BindHost, "wb_phys."+name, result, params...))
}

func physRaw(name string, result types.Type, params ...Param) Overload {
	return ov(BindHost, "wb_phys."+name, result, params...)
}

// physBuiltins are the physics builtins (rows 176-191) and the positional sound
// builtins (rows 192-193) of P6 Part 0 sections 5.2 and 5.3, in row order.
func physBuiltins() []*Builtin {
	e := arg("entity", tI)
	x, y, z := arg("x", tD), arg("y", tD), arg("z", tD)
	index := arg("index", tI)
	return []*Builtin{
		p6(sub("PhysicsGravity", "physics", "Sets the gravity of the physics world (default 0, -9.81, 0).", nil,
			physRaw("gravity", tV, x, y, z)), "Setzt die Schwerkraft der Physikwelt (Standard 0, -9,81, 0)."),
		p6(sub("AddBody", "physics", "Gives a top-level entity a dynamic, static or kinematic body shaped as a box, sphere, capsule, cylinder, cone, hull or mesh.", nil,
			physOv("add_body", tV, e, arg("kind", tStr), arg("shape", tStr), optArgF("mass", tD, 1))), "Gibt einer Entity auf oberster Ebene einen Körper der Art dynamic, static oder kinematic mit der Form box, sphere, capsule, cylinder, cone, hull oder mesh."),
		p6(sub("RemoveBody", "physics", "Removes the body of an entity.", nil,
			physOv("remove_body", tV, e)), "Entfernt den Körper einer Entity."),
		p6(sub("BodyMaterial", "physics", "Sets the friction and the bounciness of a body.", nil,
			physOv("body_material", tV, e, arg("friction", tD), arg("bounce", tD))), "Setzt Reibung und Sprungkraft eines Körpers."),
		p6(sub("BodyDamping", "physics", "Sets how fast a body loses its speed and its spin.", nil,
			physOv("body_damping", tV, e, arg("linear", tD), arg("angular", tD))), "Setzt, wie schnell ein Körper Geschwindigkeit und Drehung verliert."),
		p6(sub("ApplyImpulse", "physics", "Pushes a body at its centre with an impulse along the world axes.", nil,
			physOv("apply_impulse", tV, e, x, y, z)), "Stößt einen Körper in seiner Mitte mit einem Impuls entlang der Weltachsen an."),
		p6(sub("SetVelocity", "physics", "Sets the velocity of a body in metres per second.", nil,
			physOv("set_velocity", tV, e, x, y, z)), "Setzt die Geschwindigkeit eines Körpers in Metern pro Sekunde."),
		p6(fn("VelocityX", "physics", "Returns the x velocity of a body.", nil,
			physOv("velocity_x", tD, e)), "Gibt die x-Geschwindigkeit eines Körpers zurück."),
		p6(fn("VelocityY", "physics", "Returns the y velocity of a body.", nil,
			physOv("velocity_y", tD, e)), "Gibt die y-Geschwindigkeit eines Körpers zurück."),
		p6(fn("VelocityZ", "physics", "Returns the z velocity of a body.", nil,
			physOv("velocity_z", tD, e)), "Gibt die z-Geschwindigkeit eines Körpers zurück."),
		p6(fn("BodySleeping", "physics", "Returns True when a body has come to rest.", nil,
			physOv("body_sleeping", tB, e)), "Gibt True zurück, wenn ein Körper zur Ruhe gekommen ist."),
		p6(sub("PhysicsStep", "physics", "Advances the physics world by dt seconds; -1 uses DeltaTime.", nil,
			physRaw("step", tV, optArgF("dt", tD, -1))), "Bewegt die Physikwelt um dt Sekunden weiter; -1 nimmt DeltaTime."),
		p6(fn("CollisionCount", "physics", "Returns the number of collisions that started in the last PhysicsStep.", nil,
			physRaw("collision_count", tI)), "Gibt die Zahl der Kollisionen zurück, die im letzten PhysicsStep begannen."),
		p6(fn("CollisionA", "physics", "Returns the first entity of a collision, counted from 0.", nil,
			physOv("collision_a", tI, index)), "Gibt die erste Entity einer Kollision zurück, gezählt ab 0."),
		p6(fn("CollisionB", "physics", "Returns the second entity of a collision, counted from 0.", nil,
			physOv("collision_b", tI, index)), "Gibt die zweite Entity einer Kollision zurück, gezählt ab 0."),
		p6(fn("CollisionSpeed", "physics", "Returns the speed at which the two entities of a collision met.", nil,
			physOv("collision_speed", tD, index)), "Gibt die Geschwindigkeit zurück, mit der die zwei Entities einer Kollision aufeinandertrafen."),
		// Positional sound (rows 192-193).
		p6(sub("EmitSound", "sound", "Plays a sound from the position of an entity, looped when looped is True.", nil,
			withStmt(ov(BindHost, "wb_snd.emit_sound", tV, arg("snd", tI), e, optArgF("volume", tD, 1), optArgF("pitch", tD, 1), optArg("looped", tB, 0)))), "Spielt einen Klang von der Position einer Entity ab, mit looped True in Schleife."),
		p6(sub("SoundListener", "sound", "Hears positional sounds from an entity; 0 hears them from the rendering camera.", nil,
			withStmt(ov(BindHost, "wb_snd.sound_listener", tV, e))), "Hört Positionsklänge von einer Entity aus; 0 hört sie von der zeichnenden Kamera aus."),
	}
}
```

Edit: `internal/wasbas/builtins/builtins.go`
Old:
```go
	all = append(all, soundBuiltins()...)
	all = append(all, qbBuiltins()...)
```
New:
```go
	all = append(all, soundBuiltins()...)
	all = append(all, g3dBuiltins()...)
	all = append(all, physBuiltins()...)
	all = append(all, qbBuiltins()...)
```

- [ ] **Step 6: Run the builtin, binding and reference tests**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/builtins -count=1 && GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/lower -run '(?i)TestBuiltinBindings' -count=1 && GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/reference ./internal/wasbas/sema -count=1
```
Expected:
- `ok  	aurago/internal/wasbas/builtins`, with `TestTableOrder`, `TestRegistryInvariants` and `TestP6Bindings` green;
- `ok  	aurago/internal/wasbas/lower` (param types, Stmt and Suspends match the rows);
- `ok` for `reference` (`Erl` is still the last builtin) and for `sema`.

- [ ] **Step 7: Set the handbook coverage to partial and rebuild the text outputs**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
  "coverage": "complete",
```
New:
```json
  "coverage": "partial",
```

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp npm run build:wasbas-manual -- --html-only && git status --short -- ui/wasbas-manual
```
Expected:
- the build ends without `wasbas-manual:` errors;
- it may print warnings about the stale PDF or pending links, because coverage is partial;
- the status lists ` M ui/wasbas-manual/build.json`, whose `sourceHash` changed, plus any other text output the build rewrote;
- no deletions.

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage)' -count=1 -v
```
Expected: `ok`.
- `TestFresh` logs `warning: pdf.inputHash ...; coverage is "partial"`.
- `TestCoverage` logs `coverage is partial: N of M names have no entry`, with N of at least 101.

```bash
gofmt -l internal/wasbas && GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go vet ./internal/wasbas/builtins
```
Expected: no output.

- [ ] **Step 8: Commit**

The last argument expands to the `ui/wasbas-manual/` files that Step 7 rewrote; `git status` only reads.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): 3D, physics and positional sound builtins" -- internal/wasbas/builtins/g3d.go internal/wasbas/builtins/phys.go internal/wasbas/builtins/builtins.go internal/wasbas/builtins/builtins_test.go documentation/wasbas-manual/manual.json $(git status --porcelain -- ui/wasbas-manual | cut -c4-)
```
Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report). The commit names the five source paths, `ui/wasbas-manual/build.json`, and any other `ui/wasbas-manual/` file Step 7 listed.

### Task B4: Diagnostics WB2501 and WB6006, runtime error 73, translations

**Files:**
- Modify: `internal/wasbas/diag/catalog.go`
- Modify: `internal/wasbas/diag/catalog_test.go`
- Modify: `internal/wasbas/diag/runtime.go`
- Modify: `internal/wasbas/diag/diag_test.go`
- Modify: `internal/wasbas/prelude/exceptions.bas`
- Modify: `internal/wasbas/interp/interp.go`
- Modify: `internal/wasbas/manual/manualdata/manualdata.go`
- Modify: `ui/js/wasbas/runtime/core.js`
- Create: `internal/wasbas/sema/g3dcheck.go`
- Modify: `internal/wasbas/sema/calls.go`
- Create: `internal/wasbas/testdata/sema/p6_g3d.bas`
- Modify: `ui/lang/wasbas/en.json`, `ui/lang/wasbas/de.json`; the other 14 locale files are copies of `en.json`
- Regenerate: `internal/wasbas/testdata/ir/try.l0.ir`, `try.l1.ir`, `qb_onerror.l0.ir`, `qb_onerror.l1.ir`, and the `ui/wasbas-manual/` text outputs that `--html-only` rewrites
- Test: `internal/wasbas/testdata/sema/p6_g3d.bas`, `internal/wasbas/diag/*_test.go`

Minimal tests (§13 B4):
- The sema rows are WB6006 for `LoadMesh("assets/a.fbx")`, WB2501 for `AddBody e, "dinamic", "box"`, and no error for a variable argument. They live in the expectation program `testdata/sema/p6_g3d.bas`, not as `sema_test.go` rows. The reason: `sema/coverage_test.go` `TestCoverage` requires every WB2xxx code in a `testdata/sema` expectation, and `TestExpect` already checks that program exactly. A second copy in `sema_test.go` would test nothing new.
- `TestRuntimeMessage` gets row 73, and `TestCatalogShape` is pinned to 147 entries.
- `TestRuntimeMessages` (prelude), `TestRuntimeErrors` (manualdata) and `TestWasBasTranslations` stay green.

**Breaks and fixes:**
- **`Case 73` breaks four IR goldens.** It shifts the string pool and the `@prelude/exceptions.bas` line spans in those goldens. Step 7 regenerates them with `-update`. No other file names `exceptions.bas:<line>`.
- **`TestFresh` turns red when the catalog changes.** `SourceHash` covers the diagnostics, so Step 8 rebuilds with `--html-only`. Coverage stays "partial" from B3, so the missing handbook entries for WB2501, WB6006 and rt73 only log until G2.

- [ ] **Step 1: Impact check for the edited symbols**

Run each call on its own.

```bash
for s in Catalog RuntimeMessage runtimeMessages RuntimeErrors builtinCall; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected entries:
- `Catalog` (`internal/wasbas/diag/catalog.go`), read by `Lookup`, manualdata, `manual/run.go` and the tests. The edit only adds two entries.
- `RuntimeMessage` (`diag/runtime.go`); the edit adds one case.
- `runtimeMessages` (`interp/interp.go`), read only by `runtimeMessage`.
- `RuntimeErrors` (`manual/manualdata/manualdata.go`).
- `(*checker).builtinCall` (`sema/calls.go`), on the call-checking path.

On HIGH or CRITICAL for one of these entries, stop and report. On UNKNOWN, confirm with:

```bash
git grep -n "runtimeMessages\|RuntimeErrors\b" -- internal/wasbas
git grep -n "\.builtinCall(" -- internal/wasbas/sema
```
Expected:
- `runtimeMessages` is read in `interp.go` only.
- `RuntimeErrors` is read in `manualdata.go`, `manualdata_test.go` and `manual/run.go`.
- `builtinCall` has its call sites in `sema` only.

```bash
for s in TestCatalogShape TestRuntimeMessage; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: test-only symbols in `internal/wasbas/diag/*_test.go` (LOW or UNKNOWN).

- [ ] **Step 2: Write the failing tests**

Edit: `internal/wasbas/diag/catalog_test.go`
Old:
```go
	if len(Catalog) != 145 {
		t.Fatalf("catalog has %d entries, want 145", len(Catalog))
```
New:
```go
	if len(Catalog) != 147 {
		t.Fatalf("catalog has %d entries, want 147", len(Catalog))
```

Edit: `internal/wasbas/diag/diag_test.go`
Old:
```go
		{62, "Input past end of file"},
		{91, "Object variable not set"},
```
New:
```go
		{62, "Input past end of file"},
		{73, "Advanced feature unavailable"},
		{91, "Object variable not set"},
```

File: `internal/wasbas/testdata/sema/p6_g3d.bas`
```
' P6 compile-time checks of 3D string literals (P6 Part 0 section 9): WB2501 and WB6006; variables are checked at run time.
Dim e As Integer = CreateCube()
AddBody e, "dinamic", "box" ' expect: WB2501 @3:12
AddBody e, "Dynamic", "SPHERE"
Dim k As String = "dinamic"
AddBody e, k, "box"
Dim l As Integer = CreateLight("laser") ' expect: WB2501 @7:32
EntityTexture e, 0, "glow" ' expect: WB2501 @8:21
EntityTexture e, 0
Dim m As Integer = LoadMesh("assets/a.fbx") ' expect: WB6006 @10:29
Dim n As Integer = LoadMesh("assets/b.GLB")
```

- [ ] **Step 3: Run them and watch them fail**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/diag -count=1; GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/sema -run '(?i)(TestExpect|TestCoverage)' -count=1
```
Expected: FAIL.
- `diag`: `catalog has 145 entries, want 147`, and `RuntimeMessage(73) = "Runtime error 73"`.
- `sema`: `TestCoverage` reports `p6_g3d.bas: unknown code WB2501` and `unknown code WB6006`, and `TestExpect/p6_g3d` misses all four expected errors.

- [ ] **Step 4: Add the catalog entries and runtime error 73 everywhere it is listed**

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB2405", Error, "'{stmt}' needs 'On Error GoTo' in the same procedure"),
	entry("WB3001", Warning, "Variable '{name}' is declared but never used"),
```
New:
```go
	entry("WB2405", Error, "'{stmt}' needs 'On Error GoTo' in the same procedure"),
	entry("WB2501", Error, "'{value}' is not a valid {what}; use {choices}"),
	entry("WB3001", Warning, "Variable '{name}' is declared but never used"),
```

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB6005", Error, "Module '{name}' was not found (expected {path})"),
	entry("WB9001", Error, "Internal compiler error: {detail}. Please report this bug."),
```
New:
```go
	entry("WB6005", Error, "Module '{name}' was not found (expected {path})"),
	entry("WB6006", Error, "Mesh file '{path}' has an unsupported format; use .glb, .gltf, .obj or .stl"),
	entry("WB9001", Error, "Internal compiler error: {detail}. Please report this bug."),
```

Edit: `internal/wasbas/diag/runtime.go`
Old:
```go
	case 67:
		return "Too many files"
	case 91:
```
New:
```go
	case 67:
		return "Too many files"
	case 73:
		return "Advanced feature unavailable"
	case 91:
```

Edit: `internal/wasbas/prelude/exceptions.bas`
Old:
```
        Case 67
            Return "Too many files"
        Case 91
```
New:
```
        Case 67
            Return "Too many files"
        Case 73
            Return "Advanced feature unavailable"
        Case 91
```

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
67: "Too many files", 91: "Object variable not set"
```
New:
```go
67: "Too many files", 73: "Advanced feature unavailable", 91: "Object variable not set"
```

Edit: `internal/wasbas/manual/manualdata/manualdata.go`
Old:
```go
var RuntimeErrors = []int{3, 4, 5, 6, 7, 9, 11, 13, 20, 28, 52, 53, 54, 55, 61, 62, 64, 67, 91, 1000}
```
New:
```go
var RuntimeErrors = []int{3, 4, 5, 6, 7, 9, 11, 13, 20, 28, 52, 53, 54, 55, 61, 62, 64, 67, 73, 91, 1000}
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
    [67, 'Too many files'],
```
New:
```js
    [67, 'Too many files'],
    [73, 'Advanced feature unavailable'],
```

- [ ] **Step 5: Add the sema check**

File: `internal/wasbas/sema/g3dcheck.go`
```go
package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
)

// g3dChoice is a String argument of a P6 builtin whose literal values sema
// checks (P6 Part 0 section 9, WB2501).
type g3dChoice struct {
	arg     int
	what    string
	choices string
	valid   map[string]bool
}

// g3dChoices maps an upper-case builtin name to its checked arguments.
var g3dChoices = map[string][]g3dChoice{
	"ADDBODY": {
		{1, "body kind", "dynamic, static or kinematic", wordSet("dynamic static kinematic")},
		{2, "body shape", "box, sphere, capsule, cylinder, cone, hull or mesh", wordSet("box sphere capsule cylinder cone hull mesh")},
	},
	"CREATELIGHT": {
		{0, "light kind", "ambient, hemisphere, directional, point or spot", wordSet("ambient hemisphere directional point spot")},
	},
	"ENTITYTEXTURE": {
		{2, "texture slot", "color, emissive, normal, roughness or bump", wordSet("color emissive normal roughness bump")},
	},
}

// meshExts are the LoadMesh formats (WB6006).
var meshExts = wordSet("glb gltf obj stl")

// wordSet returns the set of the space-separated words.
func wordSet(words string) map[string]bool {
	set := map[string]bool{}
	for _, w := range strings.Fields(words) {
		set[w] = true
	}
	return set
}

// g3dArgs checks the String literal arguments of the P6 builtins. It reports
// WB6006 for a LoadMesh path whose extension is not .glb, .gltf, .obj or .stl,
// and WB2501 for a body kind or shape, light kind or texture slot that the
// runtime would reject with error 5. Both checks ignore case. A variable
// argument is checked at run time.
func (c *checker) g3dArgs(b *builtins.Builtin, args []ast.Expr) {
	name := strings.ToUpper(b.Name)
	if name == "LOADMESH" {
		if lit := stringArg(args, 0); lit != nil && !meshExts[meshExt(lit.Value)] {
			c.report("WB6006", lit.S, "path", lit.Value)
		}
		return
	}
	for _, ch := range g3dChoices[name] {
		if lit := stringArg(args, ch.arg); lit != nil && !ch.valid[strings.ToLower(lit.Value)] {
			c.report("WB2501", lit.S, "value", lit.Value, "what", ch.what, "choices", ch.choices)
		}
	}
}

// meshExt is the lower-case extension of the last path segment without its
// dot, as extOf in gfx3d.js computes it; "" when there is none.
func meshExt(p string) string {
	dot := strings.LastIndexByte(p, '.')
	if dot <= strings.LastIndexByte(p, '/') {
		return ""
	}
	return strings.ToLower(p[dot+1:])
}

// stringArg returns argument i when it is a String literal, else nil.
func stringArg(args []ast.Expr, i int) *ast.StringLit {
	if i >= len(args) {
		return nil
	}
	lit, _ := args[i].(*ast.StringLit)
	return lit
}
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
	case overloadAmbiguous:
		c.internal(name.S, "ambiguous overload of "+b.Name)
		return nil
	}
	res := &Call{Kind: CallBuiltin, Builtin: b, Overload: o, Result: o.Result}
```
New:
```go
	case overloadAmbiguous:
		c.internal(name.S, "ambiguous overload of "+b.Name)
		return nil
	}
	c.g3dArgs(b, args)
	res := &Call{Kind: CallBuiltin, Builtin: b, Overload: o, Result: o.Result}
```

- [ ] **Step 6: Add the translations**

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.rt.67": "Too many files",
```
New:
```json
  "wasbas.rt.67": "Too many files",
  "wasbas.rt.73": "Advanced feature unavailable",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.diag.WB2405": "'{stmt}' needs 'On Error GoTo' in the same procedure",
```
New:
```json
  "wasbas.diag.WB2405": "'{stmt}' needs 'On Error GoTo' in the same procedure",
  "wasbas.diag.WB2501": "'{value}' is not a valid {what}; use {choices}",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.diag.WB6005": "Module '{name}' was not found (expected {path})",
```
New:
```json
  "wasbas.diag.WB6005": "Module '{name}' was not found (expected {path})",
  "wasbas.diag.WB6006": "Mesh file '{path}' has an unsupported format; use .glb, .gltf, .obj or .stl",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.rt.67": "Zu viele Dateien",
```
New:
```json
  "wasbas.rt.67": "Zu viele Dateien",
  "wasbas.rt.73": "Erweiterte Funktion nicht verfügbar",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.diag.WB2405": "'{stmt}' braucht 'On Error GoTo' in derselben Prozedur",
```
New:
```json
  "wasbas.diag.WB2405": "'{stmt}' braucht 'On Error GoTo' in derselben Prozedur",
  "wasbas.diag.WB2501": "'{value}' ist kein gültiger Wert für {what}; erlaubt: {choices}",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.diag.WB6005": "Das Modul '{name}' wurde nicht gefunden (erwartet: {path})",
```
New:
```json
  "wasbas.diag.WB6005": "Das Modul '{name}' wurde nicht gefunden (erwartet: {path})",
  "wasbas.diag.WB6006": "Die Mesh-Datei '{path}' hat ein nicht unterstütztes Format; verwende .glb, .gltf, .obj oder .stl",
```

The other 14 locales must stay byte copies of `en.json` (`TestWasBasTranslations`).

```bash
for l in cs da el es fr hi it ja nl no pl pt sv zh; do cp ui/lang/wasbas/en.json "ui/lang/wasbas/$l.json"; done && git status --short -- ui/lang/wasbas
```
Expected: 16 modified files, `cs.json` through `zh.json`, including `de.json` and `en.json`.

- [ ] **Step 7: Run the scoped tests and regenerate the IR goldens**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/diag ./internal/wasbas/prelude ./internal/wasbas/manual/manualdata -count=1 && GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/sema -run '(?i)(TestExpect|TestCoverage)' -count=1
```
Expected: `ok` for `diag`, `prelude` (`TestRuntimeMessages`: Case 73 matches), `manualdata` and `sema`. `TestExpect/p6_g3d` reports exactly the four expected errors.

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/lower -run TestIRGoldens -count=1 -update && git status --short -- internal/wasbas/testdata/ir && GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/lower ./internal/wasbas/format -count=1
```
Expected:
- the `-update` run passes;
- the status lists exactly ` M` for `try.l0.ir`, `try.l1.ir`, `qb_onerror.l0.ir` and `qb_onerror.l1.ir`;
- the plain run prints `ok` for `lower` (goldens stable, both levels run alike) and for `format` (`TestFormatCorpus` formats `p6_g3d.bas` idempotently).

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./ui -run '(?i)TestWasBasTranslations' -count=1
```
Expected: `ok  	aurago/ui`.

```bash
gofmt -l internal/wasbas && GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go vet ./internal/wasbas/sema ./internal/wasbas/diag
```
Expected: no output.

- [ ] **Step 8: Rebuild the handbook text outputs**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp npm run build:wasbas-manual -- --html-only && git status --short -- ui/wasbas-manual
```
Expected:
- the build ends without `wasbas-manual:` errors;
- stale-PDF and pending-link warnings are allowed while coverage is partial;
- the status lists ` M ui/wasbas-manual/build.json` and any other rewritten text output;
- no deletions.

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage)' -count=1 -v
```
Expected: `ok`.
- `TestFresh` logs the stale-PDF warning.
- `TestCoverage` logs `coverage is partial: N of M names have no entry`; N now also counts `wb2501`, `wb6006` and `rt73`.

- [ ] **Step 9: Commit**

The last argument expands to the `ui/wasbas-manual/` files that Step 8 rewrote; `git status` only reads.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): WB2501, WB6006 and runtime error 73" -- internal/wasbas/diag/catalog.go internal/wasbas/diag/catalog_test.go internal/wasbas/diag/runtime.go internal/wasbas/diag/diag_test.go internal/wasbas/prelude/exceptions.bas internal/wasbas/interp/interp.go internal/wasbas/manual/manualdata/manualdata.go ui/js/wasbas/runtime/core.js internal/wasbas/sema/g3dcheck.go internal/wasbas/sema/calls.go internal/wasbas/testdata/sema/p6_g3d.bas internal/wasbas/testdata/ir/try.l0.ir internal/wasbas/testdata/ir/try.l1.ir internal/wasbas/testdata/ir/qb_onerror.l0.ir internal/wasbas/testdata/ir/qb_onerror.l1.ir ui/lang/wasbas/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json $(git status --porcelain -- ui/wasbas-manual | cut -c4-)
```
Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report). The commit names 15 source and golden paths, the 16 locale files, `ui/wasbas-manual/build.json`, and any other `ui/wasbas-manual/` file Step 8 listed.

### Task B5a: Go 3D model and the port of three's transform math

Batch 4. This task builds the Go model for all 83 `wb_g3d` rows, the port of three's math, the capture script and its table test (contract B.1, B.9). B5b adds `wb_phys`, the positional `wb_snd` rows and the interpreter dispatch.

**Design notes**
- The capture drives the real `gfx3d.js` in model mode on the vendor three. That proves the Node model and the Go model agree, not just a mirror of them.
- The scene helper gives every entity `rotation.reorder('YXZ')` together with its handle. The capture checks that every entity ends in YXZ (decision D7).
- The Go model copies four details of three that change the last digits:
  - `register` runs the reorder: the angles are re-derived through their quaternion, then the quaternion is rebuilt from the new angles.
  - `CopyEntity` takes the source quaternion and re-derives the angles, as `Object3D.copy` does.
  - `LookAt` always divides out the parent's world rotation. The scene is a parent too, and its world matrix is the identity.
  - `EntityParent keepWorld` decomposes `inverse(target world) × old parent world × local`.
- In both new Go files, every product that feeds an addition, a subtraction or a stored value is wrapped in `float64(…)`.
- D2R and R2D are computed at run time from a variable that holds `math.Pi`.

**Files:**
- Create: `scripts/wasbas/g3d-capture.mjs`. It runs the transform sequences through `gfx3d.js` (model mode, vendor three) and writes the table.
- Create (generated): `internal/wasbas/host/testdata/g3d_transforms.json`, the captured table.
- Create: `internal/wasbas/host/g3dmath.go`, the three 0.186.1 math port (§6.2), YXZ only.
- Create: `internal/wasbas/host/g3d.go`: `G3dArgs`, `G3dResult`, `G3d`, `Call` and the model of rows 93–175 (§6.3).
- Modify: `internal/wasbas/host/media.go`: the field `g3d` and `Media.G3d()`.
- Test: `internal/wasbas/host/g3d_test.go`: `TestG3dTransformsMatchThree`.

**Minimal tests:** `TestG3dTransformsMatchThree` only (§13 B5). The math gets no unit tests of its own, because every function the model uses runs in the table. The change breaks no existing test: it adds a field and a method to `Media`, and the other files are new.

- [ ] **Step 1: Write the capture script**

File: `scripts/wasbas/g3d-capture.mjs`
```js
// Generates internal/wasbas/host/testdata/g3d_transforms.json for TestG3dTransformsMatchThree (P6 Part 0 §13, Part B
// task B5a). Thirteen wb_g3d sequences, which cover every row of Part 0 §6.1, run through gfx3d.js in model mode on
// the real three of the vendor bundle three-core.iife.js; the Go model replays them through G3d.Call. The scene
// helper gives every entity rotation.reorder('YXZ') with its handle (P6-9, decision D7), and the script checks that
// every entity ends a case in the order YXZ. Each case runs on a fresh host, so its handles count from 1. A step is
// {op, args} with the BASIC arguments in order (the statement id is left out); a step whose import returns a value
// also has want. The output is deterministic. Run after scripts/build-wasbas-vendor.mjs:
//   node scripts/wasbas/g3d-capture.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO_ROOT, RUNTIME_DIR, VENDOR_DIR, loadRuntime } from './node-host.mjs';

const OUT = path.join(REPO_ROOT, 'internal', 'wasbas', 'host', 'testdata', 'g3d_transforms.json');
const STMT = 0;

// xyz reads the local (global 0) or world (global 1) position of h; pyr reads its angles in degrees.
const xyz = (h, global) => [['entity_x', h, global], ['entity_y', h, global], ['entity_z', h, global]];
const pyr = (h) => [['entity_pitch', h], ['entity_yaw', h], ['entity_roll', h]];

// CASES are [name, steps]; a step is [op, ...BASIC arguments]. The comment above a case names the §6.1 rows it covers.
const CASES = [
  // PositionEntity local; EntityX/Y/Z local and global.
  ['position_local', [['create_pivot'], ['position_entity', 1, 1.5, -2.25, 3.125, 0], ...xyz(1, 0), ['entity_x', 1, 1]]],
  // PositionEntity global below a turned, scaled parent (Object3D.worldToLocal).
  ['position_global', [
    ['create_pivot'],
    ['rotate_entity', 1, 20, 35, -10],
    ['scale_entity', 1, 2, 2, 2],
    ['position_entity', 1, 4, -1, 2.5, 0],
    ['create_pivot'],
    ['entity_parent', 2, 1, 0],
    ['position_entity', 2, 5, 6, 7, 1],
    ...xyz(2, 0),
    ...xyz(2, 1),
  ]],
  // RotateEntity keeps the angles as set (EntityPitch/Yaw/Roll).
  ['rotate', [['create_pivot'], ['rotate_entity', 1, 30, 45, 60], ...pyr(1), ['rotate_entity', 1, -120, 200, 15], ...pyr(1)]],
  // TurnEntity multiplies the quaternion; three re-derives the angles.
  ['turn', [
    ['create_pivot'],
    ['rotate_entity', 1, 10, 20, 30],
    ['turn_entity', 1, 5, -15, 25],
    ...pyr(1),
    ['turn_entity', 1, 25, -40, 15],
    ...pyr(1),
  ]],
  // A pitch near 90 degrees takes the second branch of the YXZ case (Euler.js:225-228).
  ['turn_steep', [['create_pivot'], ['turn_entity', 1, 89.99, 30, 0], ...pyr(1), ['rotate_entity', 1, 90, 30, 0], ...pyr(1)]],
  // MoveEntity moves along the entity's own axes (translateX/Y/Z).
  ['move', [
    ['create_pivot'],
    ['rotate_entity', 1, 0, 90, 0],
    ['move_entity', 1, 1, 2, 3],
    ...xyz(1, 0),
    ['rotate_entity', 1, 30, 60, 90],
    ['move_entity', 1, -1, 0.5, 2],
    ...xyz(1, 0),
  ]],
  // TranslateEntity adds to the position; ScaleEntity scales the space of the children.
  ['translate_scale', [
    ['create_pivot'],
    ['rotate_entity', 1, 45, 45, 45],
    ['scale_entity', 1, 0.5, 3, 1.25],
    ['translate_entity', 1, 1, 2, 3],
    ['translate_entity', 1, -0.25, 0, 0.75],
    ...xyz(1, 0),
    ['create_pivot'],
    ['entity_parent', 2, 1, 0],
    ['position_entity', 2, 1, 1, 1, 0],
    ...xyz(2, 1),
  ]],
  // LookAt with the camera branch: a plain view, straight down (up and z parallel) and at the eye itself.
  ['look_at', [
    ['create_camera', 60],
    ['position_entity', 1, 3, 4, 5, 0],
    ['look_at', 1, 0, 0, 0],
    ...pyr(1),
    ['look_at', 1, 3, -6, 5],
    ...pyr(1),
    ['look_at', 1, 3, 4, 5],
    ...pyr(1),
  ]],
  // PointEntity of a child of a turned parent (its world rotation is divided out); EntityDistance.
  ['point_entity', [
    ['create_pivot'],
    ['rotate_entity', 1, 0, 50, 10],
    ['position_entity', 1, -2, 1, 0, 0],
    ['create_pivot'],
    ['entity_parent', 2, 1, 0],
    ['position_entity', 2, 0, 0, 2, 0],
    ['create_pivot'],
    ['position_entity', 3, 5, 1, -3, 0],
    ['point_entity', 2, 3],
    ...pyr(2),
    ['entity_distance', 2, 3],
  ]],
  // EntityParent with keepWorld (Object3D.attach) into a turned, scaled parent and back to the scene.
  ['parent_keep_world', [
    ['create_pivot'],
    ['position_entity', 1, 1, 2, 3, 0],
    ['rotate_entity', 1, 10, 20, 30],
    ['create_pivot'],
    ['position_entity', 2, -4, 5, 0.5, 0],
    ['rotate_entity', 2, 0, 45, 0],
    ['scale_entity', 2, 2, 2, 2],
    ['entity_parent', 1, 2, 1],
    ...xyz(1, 0),
    ...xyz(1, 1),
    ...pyr(1),
    ['entity_parent', 1, 0, 1],
    ...xyz(1, 0),
    ...pyr(1),
  ]],
  // EntityParent without keepWorld (Object3D.add): a chain of three, then a turn of the middle one.
  ['parent_chain', [
    ['create_pivot'],
    ['create_pivot'],
    ['create_pivot'],
    ['position_entity', 1, 1, 0, 0, 0],
    ['rotate_entity', 1, 0, 30, 0],
    ['position_entity', 2, 0, 2, 0, 0],
    ['rotate_entity', 2, 15, 0, 0],
    ['position_entity', 3, 0, 0, -3, 0],
    ['entity_parent', 2, 1, 0],
    ['entity_parent', 3, 2, 0],
    ...xyz(3, 1),
    ['turn_entity', 2, 0, 90, 0],
    ...xyz(3, 1),
    ['entity_distance', 1, 3],
  ]],
  // CopyEntity of a child is a top-level copy with the local transform; FreeEntity frees the subtree, and the
  // handle counter goes on.
  ['copy_free', [
    ['create_pivot'],
    ['position_entity', 1, 1, 1, 1, 0],
    ['rotate_entity', 1, 15, 25, 35],
    ['scale_entity', 1, 1, 3, 1],
    ['create_pivot'],
    ['entity_parent', 1, 2, 0],
    ['copy_entity', 1],
    ...xyz(3, 1),
    ...pyr(3),
    ['free_entity', 2],
    ['create_pivot'],
  ]],
  // EntityDistance of two top-level entities.
  ['distance', [
    ['create_pivot'],
    ['create_pivot'],
    ['position_entity', 1, 0.1, 0.2, 0.3, 0],
    ['position_entity', 2, -1.7, 2.9, 4.4, 0],
    ['entity_distance', 1, 2],
  ]],
];

// loadG3d runs the scripts that wb_g3d needs in model mode (the vendor three, gfx3d-scene.js and gfx3d.js) in this
// context, as the Node host does.
function loadG3d(R) {
  globalThis.self ??= globalThis;
  for (const item of R.scriptsFor(['wb_g3d'], false)) {
    const filename = path.join(item.dir === 'vendor' ? VENDOR_DIR : RUNTIME_DIR, item.file);
    vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
    R.loadedScripts.add(item.dir + '/' + item.file);
  }
}

// run calls the steps on a fresh model-mode host and returns them with the values the imports gave.
function run(R, name, steps) {
  const host = R.createHost({ g3dModel: true });
  const g3d = host.imports.wb_g3d;
  const out = steps.map(function (step, i) {
    const [op, ...args] = step;
    if (typeof g3d[op] !== 'function') throw new Error(name + ' step ' + i + ': no import wb_g3d.' + op);
    const value = g3d[op](...args, STMT);
    const rec = { op, args };
    if (value !== undefined) {
      if (!Number.isFinite(value)) throw new Error(name + ' step ' + i + ': ' + op + ' gave ' + value);
      rec.want = value;
    }
    return rec;
  });
  for (const rec of host.g3d.entities.values()) {
    if (rec.obj.rotation.order !== 'YXZ') throw new Error(name + ': entity ' + rec.h + ' has the Euler order ' + rec.obj.rotation.order);
  }
  return out;
}

const R = loadRuntime();
loadG3d(R);
const cases = CASES.map(([name, steps]) => ({ name, steps: run(R, name, steps) }));
const lines = ['{', '  "revision": ' + JSON.stringify(String(globalThis.WasBasThree.REVISION)) + ',', '  "cases": ['];
cases.forEach(function (c, i) {
  lines.push('    {"name": ' + JSON.stringify(c.name) + ', "steps": [');
  c.steps.forEach(function (s, j) {
    lines.push('      ' + JSON.stringify(s) + (j < c.steps.length - 1 ? ',' : ''));
  });
  lines.push('    ]}' + (i < cases.length - 1 ? ',' : ''));
});
lines.push('  ]', '}', '');
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join('\n'));
const total = cases.reduce((n, c) => n + c.steps.length, 0);
console.log('wrote ' + path.relative(REPO_ROOT, OUT).split(path.sep).join('/') + ' (' + cases.length + ' cases, ' + total + ' steps)');
```

- [ ] **Step 2: Generate the transform table**

```bash
node scripts/wasbas/g3d-capture.mjs && sha256sum internal/wasbas/host/testdata/g3d_transforms.json
node scripts/wasbas/g3d-capture.mjs && sha256sum internal/wasbas/host/testdata/g3d_transforms.json
wc -c < internal/wasbas/host/testdata/g3d_transforms.json
git status --porcelain --untracked-files=all -- scripts/wasbas internal/wasbas/host
```
Expected:
- Each run prints `wrote internal/wasbas/host/testdata/g3d_transforms.json (13 cases, 161 steps)`, followed by the same SHA-256 both times.
- The size is about 10,000 bytes.
- The status lists exactly `?? internal/wasbas/host/testdata/g3d_transforms.json` and `?? scripts/wasbas/g3d-capture.mjs`.

If the script stops with "no import wb_g3d.…" or "ENOENT … three-core.iife.js", then B1b or A1's vendor build is missing. Stop and report.

Review checklist:
- [ ] Deterministic: both runs give the same SHA-256.
- [ ] Within cap: the file is under 64 KB.
- [ ] No foreign paths: the status shows only the two B5a paths.
- [ ] Spot check: in case `rotate`, the first `entity_pitch` step has `want` within 1e-12 of 30. In case `copy_free`, the last step has `"want":4`.

- [ ] **Step 3: Write the failing table test**

File: `internal/wasbas/host/g3d_test.go`
```go
package host

import (
	"encoding/json"
	"math"
	"os"
	"testing"
)

// g3dStep is one step of testdata/g3d_transforms.json: a wb_g3d import, its BASIC arguments in order and, when the
// import returns a value, the value gfx3d.js gave on the real three.
type g3dStep struct {
	Op   string    `json:"op"`
	Args []float64 `json:"args"`
	Want *float64  `json:"want"`
}

// g3dTransformOps are the rows of Part 0 §6.1, which the capture must cover.
var g3dTransformOps = []string{
	"position_entity", "move_entity", "translate_entity", "rotate_entity", "turn_entity", "scale_entity",
	"point_entity", "look_at", "entity_parent", "entity_x", "entity_y", "entity_z", "entity_pitch", "entity_yaw",
	"entity_roll", "entity_distance", "copy_entity",
}

// TestG3dTransformsMatchThree replays the sequences that scripts/wasbas/g3d-capture.mjs ran through gfx3d.js in
// model mode on the real three, each on a fresh model, and compares every handle and value within 1e-9 (P6 Part 0
// §13). A larger difference means an operation of g3dmath.go or g3d.go differs from three.
func TestG3dTransformsMatchThree(t *testing.T) {
	data, err := os.ReadFile("testdata/g3d_transforms.json")
	if err != nil {
		t.Fatal(err)
	}
	var capture struct {
		Cases []struct {
			Name  string    `json:"name"`
			Steps []g3dStep `json:"steps"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(data, &capture); err != nil {
		t.Fatal(err)
	}
	if len(capture.Cases) < 12 {
		t.Fatalf("%d cases, want at least 12", len(capture.Cases))
	}
	seen := map[string]bool{}
	for _, c := range capture.Cases {
		g := NewMedia(0, nil, nil).G3d()
		for n, s := range c.Steps {
			seen[s.Op] = true
			idx, ok := index["wb_g3d."+s.Op]
			if !ok {
				t.Fatalf("%s step %d: no import wb_g3d.%s", c.Name, n, s.Op)
			}
			imp := Registry[idx]
			params := imp.Params
			if imp.Stmt {
				params = params[:len(params)-1]
			}
			if len(params) != len(s.Args) {
				t.Fatalf("%s step %d: %s takes %d arguments, the step has %d", c.Name, n, s.Op, len(params), len(s.Args))
			}
			var a G3dArgs
			for k, vt := range params {
				switch vt {
				case VI32:
					a.I = append(a.I, int32(s.Args[k]))
				case VF64:
					a.F = append(a.F, s.Args[k])
				default:
					t.Fatalf("%s step %d: %s has a parameter of type %d", c.Name, n, s.Op, vt)
				}
			}
			res := g.Call(idx, a)
			if res.Err != 0 {
				t.Fatalf("%s step %d: %s gives error %d", c.Name, n, s.Op, res.Err)
			}
			if s.Want == nil {
				continue
			}
			got, want := float64(res.I), *s.Want
			if len(imp.Results) == 1 && imp.Results[0] == VF64 {
				got = res.F
			}
			if math.Abs(got-want) > 1e-9 {
				t.Errorf("%s step %d: %s%v = %.17g, three gives %.17g", c.Name, n, s.Op, s.Args, got, want)
			}
		}
	}
	for _, op := range g3dTransformOps {
		if !seen[op] {
			t.Errorf("the capture has no %s step", op)
		}
	}
}
```

- [ ] **Step 4: Run the test and watch it fail**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host -run '(?i)(G3dTransformsMatchThree)' -count=1
```
Expected: `FAIL	aurago/internal/wasbas/host [build failed]` with `undefined: G3dArgs` and `NewMedia(0, nil, nil).G3d undefined`.

- [ ] **Step 5: Write the math port**

File: `internal/wasbas/host/g3dmath.go`
```go
package host

import "math"

// The three.js math of the 3D model (P6 Part 0 §6.1-§6.2), ported from three 0.186.1 (node_modules/three/src/math):
// the same operations in the same order, so the Go machine and the Node model mode give the same digits. Every
// product that feeds an addition, a subtraction or a stored value is wrapped in float64(...): an explicit conversion
// rounds, which forbids a fused multiply-add (Go spec, "Floating-point operators"). Only Go's sin, cos, asin and
// atan2 may differ from V8's in the last bit; TestG3dTransformsMatchThree allows 1e-9. Euler angles use the order
// YXZ only (P6-9).

// Vec3 is three's Vector3.
type Vec3 struct{ X, Y, Z float64 }

// Quat is three's Quaternion.
type Quat struct{ X, Y, Z, W float64 }

// Mat4 is three's Matrix4: the 16 elements in column-major order, as Matrix4.elements holds them.
type Mat4 [16]float64

// g3dPi holds math.Pi in a variable, so d2r and r2d are computed at run time like three's Math.PI / 180 and
// 180 / Math.PI. A constant expression would be rounded once from the exact value and could differ in the last bit.
var g3dPi = math.Pi

// d2r is MathUtils.DEG2RAD.
var d2r = g3dPi / 180

// r2d is MathUtils.RAD2DEG.
var r2d = 180 / g3dPi

// g3dIdentity is Matrix4.identity(), which is also the world matrix of the scene.
var g3dIdentity = Mat4{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}

// g3dClamp is MathUtils.clamp, Math.max(lo, Math.min(hi, v)); NaN stays NaN.
func g3dClamp(v, lo, hi float64) float64 { return math.Max(lo, math.Min(hi, v)) }

// LengthSq is Vector3.lengthSq (Vector3.js:758).
func (v Vec3) LengthSq() float64 {
	return float64(v.X*v.X) + float64(v.Y*v.Y) + float64(v.Z*v.Z)
}

// Length is Vector3.length (Vector3.js:769).
func (v Vec3) Length() float64 { return math.Sqrt(v.LengthSq()) }

// Normalize is Vector3.normalize (Vector3.js:792): a multiplication by 1 / (length || 1), so a zero or NaN length
// keeps the vector.
func (v Vec3) Normalize() Vec3 {
	l := v.Length()
	if l == 0 || math.IsNaN(l) {
		l = 1
	}
	s := 1 / l
	return Vec3{float64(v.X * s), float64(v.Y * s), float64(v.Z * s)}
}

// Cross is Vector3.crossVectors(v, b) (Vector3.js:870).
func (v Vec3) Cross(b Vec3) Vec3 {
	return Vec3{
		float64(v.Y*b.Z) - float64(v.Z*b.Y),
		float64(v.Z*b.X) - float64(v.X*b.Z),
		float64(v.X*b.Y) - float64(v.Y*b.X),
	}
}

// ApplyQuat is Vector3.applyQuaternion (Vector3.js:471-490) for a unit quaternion.
func (v Vec3) ApplyQuat(q Quat) Vec3 {
	tx := float64(2 * (float64(q.Y*v.Z) - float64(q.Z*v.Y)))
	ty := float64(2 * (float64(q.Z*v.X) - float64(q.X*v.Z)))
	tz := float64(2 * (float64(q.X*v.Y) - float64(q.Y*v.X)))
	return Vec3{
		v.X + float64(q.W*tx) + float64(q.Y*tz) - float64(q.Z*ty),
		v.Y + float64(q.W*ty) + float64(q.Z*tx) - float64(q.X*tz),
		v.Z + float64(q.W*tz) + float64(q.X*ty) - float64(q.Y*tx),
	}
}

// ApplyMat4 is Vector3.applyMatrix4 (Vector3.js:450-463), with the perspective divide.
func (v Vec3) ApplyMat4(m Mat4) Vec3 {
	x, y, z := v.X, v.Y, v.Z
	w := 1 / (float64(m[3]*x) + float64(m[7]*y) + float64(m[11]*z) + m[15])
	return Vec3{
		float64((float64(m[0]*x) + float64(m[4]*y) + float64(m[8]*z) + m[12]) * w),
		float64((float64(m[1]*x) + float64(m[5]*y) + float64(m[9]*z) + m[13]) * w),
		float64((float64(m[2]*x) + float64(m[6]*y) + float64(m[10]*z) + m[14]) * w),
	}
}

// translate is Object3D.translateOnAxis (Object3D.js:608-619): the axis turned by q, times d, added to v.
func (v Vec3) translate(axis Vec3, q Quat, d float64) Vec3 {
	t := axis.ApplyQuat(q)
	return Vec3{v.X + float64(t.X*d), v.Y + float64(t.Y*d), v.Z + float64(t.Z*d)}
}

// QuatFromEuler is Quaternion.setFromEuler for the order YXZ (Quaternion.js:301-330); x, y, z in radians.
func QuatFromEuler(x, y, z float64) Quat {
	c1, c2, c3 := math.Cos(x/2), math.Cos(y/2), math.Cos(z/2)
	s1, s2, s3 := math.Sin(x/2), math.Sin(y/2), math.Sin(z/2)
	return Quat{
		X: float64(s1*c2*c3) + float64(c1*s2*s3),
		Y: float64(c1*s2*c3) - float64(s1*c2*s3),
		Z: float64(c1*c2*s3) - float64(s1*s2*c3),
		W: float64(c1*c2*c3) + float64(s1*s2*s3),
	}
}

// QuatFromAxisAngle is Quaternion.setFromAxisAngle (Quaternion.js:378-391) for a unit axis.
func QuatFromAxisAngle(axis Vec3, angle float64) Quat {
	half := angle / 2
	s := math.Sin(half)
	return Quat{float64(axis.X * s), float64(axis.Y * s), float64(axis.Z * s), math.Cos(half)}
}

// QuatFromRotationMatrix is Quaternion.setFromRotationMatrix (Quaternion.js:399-453); the upper 3x3 of m is a pure
// rotation.
func QuatFromRotationMatrix(m Mat4) Quat {
	m11, m12, m13 := m[0], m[4], m[8]
	m21, m22, m23 := m[1], m[5], m[9]
	m31, m32, m33 := m[2], m[6], m[10]
	trace := m11 + m22 + m33
	switch {
	case trace > 0:
		s := float64(0.5 / math.Sqrt(trace+1.0))
		return Quat{W: 0.25 / s, X: float64((m32 - m23) * s), Y: float64((m13 - m31) * s), Z: float64((m21 - m12) * s)}
	case m11 > m22 && m11 > m33:
		s := float64(2.0 * math.Sqrt(1.0+m11-m22-m33))
		return Quat{W: (m32 - m23) / s, X: float64(0.25 * s), Y: (m12 + m21) / s, Z: (m13 + m31) / s}
	case m22 > m33:
		s := float64(2.0 * math.Sqrt(1.0+m22-m11-m33))
		return Quat{W: (m13 - m31) / s, X: (m12 + m21) / s, Y: float64(0.25 * s), Z: (m23 + m32) / s}
	default:
		s := float64(2.0 * math.Sqrt(1.0+m33-m11-m22))
		return Quat{W: (m21 - m12) / s, X: (m13 + m31) / s, Y: (m23 + m32) / s, Z: float64(0.25 * s)}
	}
}

// Mul is multiplyQuaternions(a, b) (Quaternion.js:686-700): a times b.
func (a Quat) Mul(b Quat) Quat {
	return Quat{
		X: float64(a.X*b.W) + float64(a.W*b.X) + float64(a.Y*b.Z) - float64(a.Z*b.Y),
		Y: float64(a.Y*b.W) + float64(a.W*b.Y) + float64(a.Z*b.X) - float64(a.X*b.Z),
		Z: float64(a.Z*b.W) + float64(a.W*b.Z) + float64(a.X*b.Y) - float64(a.Y*b.X),
		W: float64(a.W*b.W) - float64(a.X*b.X) - float64(a.Y*b.Y) - float64(a.Z*b.Z),
	}
}

// Conjugate is Quaternion.invert, which is conjugate() (Quaternion.js:558-581); x * -1 equals -x in IEEE 754.
func (q Quat) Conjugate() Quat { return Quat{-q.X, -q.Y, -q.Z, q.W} }

// EulerFromQuat is Euler.setFromQuaternion for the order YXZ (Euler.js:328-334): makeRotationFromQuaternion, then
// the YXZ case of setFromRotationMatrix. The angles are in radians.
func EulerFromQuat(q Quat) (x, y, z float64) {
	return eulerYXZ(Compose(Vec3{}, q, Vec3{1, 1, 1}))
}

// eulerYXZ is the YXZ case of Euler.setFromRotationMatrix (Euler.js:216-232).
func eulerYXZ(m Mat4) (x, y, z float64) {
	m11, m13 := m[0], m[8]
	m21, m22, m23 := m[1], m[5], m[9]
	m31, m33 := m[2], m[10]
	x = math.Asin(-g3dClamp(m23, -1, 1))
	if math.Abs(m23) < 0.9999999 {
		return x, math.Atan2(m13, m33), math.Atan2(m21, m22)
	}
	return x, math.Atan2(-m31, m11), 0
}

// Compose is Matrix4.compose (Matrix4.js:1022-1056): position p, rotation q, scale s.
func Compose(p Vec3, q Quat, s Vec3) Mat4 {
	x, y, z, w := q.X, q.Y, q.Z, q.W
	x2, y2, z2 := x+x, y+y, z+z
	xx, xy, xz := float64(x*x2), float64(x*y2), float64(x*z2)
	yy, yz, zz := float64(y*y2), float64(y*z2), float64(z*z2)
	wx, wy, wz := float64(w*x2), float64(w*y2), float64(w*z2)
	return Mat4{
		float64((1 - (yy + zz)) * s.X), float64((xy + wz) * s.X), float64((xz - wy) * s.X), 0,
		float64((xy - wz) * s.Y), float64((1 - (xx + zz)) * s.Y), float64((yz + wx) * s.Y), 0,
		float64((xz + wy) * s.Z), float64((yz - wx) * s.Z), float64((1 - (xx + yy)) * s.Z), 0,
		p.X, p.Y, p.Z, 1,
	}
}

// DeterminantAffine is Matrix4.determinantAffine (Matrix4.js:661-673).
func (m Mat4) DeterminantAffine() float64 {
	n11, n12, n13 := m[0], m[4], m[8]
	n21, n22, n23 := m[1], m[5], m[9]
	n31, n32, n33 := m[2], m[6], m[10]
	return float64(n11*(float64(n22*n33)-float64(n23*n32))) -
		float64(n12*(float64(n21*n33)-float64(n23*n31))) +
		float64(n13*(float64(n21*n32)-float64(n22*n31)))
}

// Decompose is Matrix4.decompose (Matrix4.js:1071-1124): position, rotation and scale; a negative determinant
// negates the x scale, a zero one gives the identity rotation and scale 1.
func (m Mat4) Decompose() (Vec3, Quat, Vec3) {
	pos := Vec3{m[12], m[13], m[14]}
	det := m.DeterminantAffine()
	if det == 0 {
		return pos, Quat{W: 1}, Vec3{1, 1, 1}
	}
	sx := Vec3{m[0], m[1], m[2]}.Length()
	sy := Vec3{m[4], m[5], m[6]}.Length()
	sz := Vec3{m[8], m[9], m[10]}.Length()
	if det < 0 {
		sx = -sx
	}
	r := m
	ix, iy, iz := 1/sx, 1/sy, 1/sz
	r[0], r[1], r[2] = float64(r[0]*ix), float64(r[1]*ix), float64(r[2]*ix)
	r[4], r[5], r[6] = float64(r[4]*iy), float64(r[5]*iy), float64(r[6]*iy)
	r[8], r[9], r[10] = float64(r[8]*iz), float64(r[9]*iz), float64(r[10]*iz)
	return pos, QuatFromRotationMatrix(r), Vec3{sx, sy, sz}
}

// ExtractRotation is Matrix4.extractRotation (Matrix4.js:289-326): the columns divided by their lengths; a singular
// matrix gives the identity.
func (m Mat4) ExtractRotation() Mat4 {
	if m.DeterminantAffine() == 0 {
		return g3dIdentity
	}
	sx := 1 / Vec3{m[0], m[1], m[2]}.Length()
	sy := 1 / Vec3{m[4], m[5], m[6]}.Length()
	sz := 1 / Vec3{m[8], m[9], m[10]}.Length()
	return Mat4{
		float64(m[0] * sx), float64(m[1] * sx), float64(m[2] * sx), 0,
		float64(m[4] * sy), float64(m[5] * sy), float64(m[6] * sy), 0,
		float64(m[8] * sz), float64(m[9] * sz), float64(m[10] * sz), 0,
		0, 0, 0, 1,
	}
}

// Mul is multiplyMatrices(a, b) (Matrix4.js:562-600): a times b, each element summed in three's order.
func (a Mat4) Mul(b Mat4) Mat4 {
	var t Mat4
	for r := 0; r < 4; r++ {
		for c := 0; c < 4; c++ {
			t[4*c+r] = float64(a[r]*b[4*c]) + float64(a[4+r]*b[4*c+1]) + float64(a[8+r]*b[4*c+2]) + float64(a[12+r]*b[4*c+3])
		}
	}
	return t
}

// Invert is Matrix4.invert (Matrix4.js:735-786), the gl-matrix cofactor form; a zero determinant gives the zero
// matrix.
func (m Mat4) Invert() Mat4 {
	n11, n21, n31, n41 := m[0], m[1], m[2], m[3]
	n12, n22, n32, n42 := m[4], m[5], m[6], m[7]
	n13, n23, n33, n43 := m[8], m[9], m[10], m[11]
	n14, n24, n34, n44 := m[12], m[13], m[14], m[15]
	t1 := float64(n11*n22) - float64(n21*n12)
	t2 := float64(n11*n32) - float64(n31*n12)
	t3 := float64(n11*n42) - float64(n41*n12)
	t4 := float64(n21*n32) - float64(n31*n22)
	t5 := float64(n21*n42) - float64(n41*n22)
	t6 := float64(n31*n42) - float64(n41*n32)
	t7 := float64(n13*n24) - float64(n23*n14)
	t8 := float64(n13*n34) - float64(n33*n14)
	t9 := float64(n13*n44) - float64(n43*n14)
	t10 := float64(n23*n34) - float64(n33*n24)
	t11 := float64(n23*n44) - float64(n43*n24)
	t12 := float64(n33*n44) - float64(n43*n34)
	det := float64(t1*t12) - float64(t2*t11) + float64(t3*t10) + float64(t4*t9) - float64(t5*t8) + float64(t6*t7)
	if det == 0 {
		return Mat4{}
	}
	d := 1 / det
	return Mat4{
		float64((float64(n22*t12) - float64(n32*t11) + float64(n42*t10)) * d),
		float64((float64(n31*t11) - float64(n21*t12) - float64(n41*t10)) * d),
		float64((float64(n24*t6) - float64(n34*t5) + float64(n44*t4)) * d),
		float64((float64(n33*t5) - float64(n23*t6) - float64(n43*t4)) * d),
		float64((float64(n32*t9) - float64(n12*t12) - float64(n42*t8)) * d),
		float64((float64(n11*t12) - float64(n31*t9) + float64(n41*t8)) * d),
		float64((float64(n34*t3) - float64(n14*t6) - float64(n44*t2)) * d),
		float64((float64(n13*t6) - float64(n33*t3) + float64(n43*t2)) * d),
		float64((float64(n12*t11) - float64(n22*t9) + float64(n42*t7)) * d),
		float64((float64(n21*t9) - float64(n11*t11) - float64(n41*t7)) * d),
		float64((float64(n14*t5) - float64(n24*t3) + float64(n44*t1)) * d),
		float64((float64(n23*t3) - float64(n13*t5) - float64(n43*t1)) * d),
		float64((float64(n22*t8) - float64(n12*t10) - float64(n32*t7)) * d),
		float64((float64(n11*t10) - float64(n21*t8) + float64(n31*t7)) * d),
		float64((float64(n24*t2) - float64(n14*t4) - float64(n34*t1)) * d),
		float64((float64(n13*t4) - float64(n23*t2) + float64(n33*t1)) * d),
	}
}

// LookAt is Matrix4.lookAt (Matrix4.js:483-528): the rotation whose -Z looks from eye toward target, with the
// nudges for eye == target and for up parallel to the view. Only the upper 3x3 is three's; the rest is the identity.
func LookAt(eye, target, up Vec3) Mat4 {
	z := Vec3{eye.X - target.X, eye.Y - target.Y, eye.Z - target.Z}
	if z.LengthSq() == 0 {
		z.Z = 1
	}
	z = z.Normalize()
	x := up.Cross(z)
	if x.LengthSq() == 0 {
		if math.Abs(up.Z) == 1 {
			z.X += 0.0001
		} else {
			z.Z += 0.0001
		}
		z = z.Normalize()
		x = up.Cross(z)
	}
	x = x.Normalize()
	y := z.Cross(x)
	return Mat4{x.X, x.Y, x.Z, 0, y.X, y.Y, y.Z, 0, z.X, z.Y, z.Z, 0, 0, 0, 0, 1}
}
```

- [ ] **Step 6: Write the model**

File: `internal/wasbas/host/g3d.go`
```go
package host

import (
	"math"
	"path"
	"slices"
	"strconv"
	"strings"
)

// The wb_g3d model of the Go machine (P6 Part 0 §6.2-§6.3, contract B.9). It checks every row exactly as gfx3d.js
// does in model mode (host.g3dModel) and keeps the transforms with the three port of g3dmath.go, so handles, errors
// and transform values match the Node model mode (TestG3dTransformsMatchThree). It keeps no geometry, materials,
// picks, particles or animations: CameraPick, the picked and projected values and AnimationCount are 0.

// Limits of the 3D world (§5.1), as in gfx3d.js and gfx3d-scene.js.
const (
	g3dMaxEntities = 50000
	g3dMaxTextures = 1024
	g3dMaxVerts    = 1000000
	g3dMaxTris     = 2000000
	g3dMaxPoints   = 200000
)

// g3dLightKinds are the CreateLight kinds.
var g3dLightKinds = map[string]bool{"ambient": true, "hemisphere": true, "directional": true, "point": true, "spot": true}

// g3dSlots are the EntityTexture slots.
var g3dSlots = map[string]bool{"color": true, "emissive": true, "normal": true, "roughness": true, "bump": true}

// g3dMeshExts are the LoadMesh file extensions.
var g3dMeshExts = map[string]bool{"glb": true, "gltf": true, "obj": true, "stl": true}

// g3dCopyKind maps the kinds CopyEntity accepts to the kind of the copy.
var g3dCopyKind = map[string]string{"pivot": "pivot", "mesh": "mesh", "built": "mesh", "model": "model", "child": "model"}

// G3dArgs holds the BASIC arguments of one call by type, in order, without the statement id (contract B.9).
type G3dArgs struct {
	I []int32
	F []float64
	S []string
}

// G3dResult is the outcome of one call: the i32 or f64 result, and Err, the error number (0 = none).
type G3dResult struct {
	I   int32
	F   float64
	Err int32
}

// g3dEntity is one entity (§6.2). kind is pivot, mesh, built, model, child, camera, light, emitter or points, and
// light is the kind of a light. parent nil is the scene. rot holds the Euler angles in radians, order YXZ, which
// three re-derives after every quaternion change. verts and tris count a CreateMesh mesh, points a point cloud.
type g3dEntity struct {
	h        int32
	kind     string
	light    string
	parent   *g3dEntity
	children []*g3dEntity
	pos      Vec3
	quat     Quat
	rot      Vec3
	scale    Vec3
	visible  bool
	verts    int
	tris     int
	points   int
}

// G3d is the 3D model of one run (Media.G3d). The handle counters start at 1 and never reuse a number; cameras
// lists the live cameras, oldest first; memo maps "entity:lower-case name" to a FindChild placeholder.
type G3d struct {
	md       *Media
	ents     map[int32]*g3dEntity
	last     int32
	textures map[int32]bool
	lastTex  int32
	cameras  []int32
	memo     map[string]int32
}

// Call runs registry row idx, a wb_g3d row, with the arguments a (§5.1, §6.3); any other row gives the zero result.
func (g *G3d) Call(idx int, a G3dArgs) G3dResult {
	switch {
	case idx < IdxG3dRenderWorld:
		return G3dResult{}
	case idx <= IdxG3dProjectedY:
		return g.worldRow(idx, a)
	case idx <= IdxG3dFreeEntity:
		return g.makeRow(idx, a)
	case idx <= IdxG3dEntityDistance:
		return g.transformRow(idx, a)
	case idx <= IdxG3dFreeTexture:
		return g.lookRow(idx, a)
	case idx <= IdxG3dAnimationCount:
		return g.fxRow(idx, a)
	}
	return G3dResult{}
}

// g3dFail is the result of error n.
func g3dFail(n int32) G3dResult { return G3dResult{Err: n} }

// g3dCheck is error 5 when bad, else the zero result.
func g3dCheck(bad bool) G3dResult {
	if bad {
		return g3dFail(5)
	}
	return G3dResult{}
}

// g3dFOV reports a field of view in 1..179 degrees.
func g3dFOV(f float64) bool { return f >= 1 && f <= 179 }

// g3dSegments reports a segment count in 3..128.
func g3dSegments(n int32) bool { return n >= 3 && n <= 128 }

// newG3dEntity is a new Object3D: at the origin, unturned, scale 1, visible.
func newG3dEntity(kind string) *g3dEntity {
	return &g3dEntity{kind: kind, quat: Quat{W: 1}, scale: Vec3{1, 1, 1}, visible: true}
}

// get returns the live entity h, or nil (error 5) when there is none or kind is not empty and differs.
func (g *G3d) get(h int32, kind string) *g3dEntity {
	e := g.ents[h]
	if e == nil || (kind != "" && e.kind != kind) {
		return nil
	}
	return e
}

// room reports whether another entity fits under the limit of 50,000 live entities (else error 7).
func (g *G3d) room() bool { return len(g.ents) < g3dMaxEntities }

// top registers a new top-level entity of kind and returns its handle, or error 7.
func (g *G3d) top(kind string) G3dResult {
	if !g.room() {
		return g3dFail(7)
	}
	return G3dResult{I: g.register(newG3dEntity(kind), nil)}
}

// register is gfx3d-scene.js g.register: parent (nil = the scene) receives e as its last child, then
// rotation.reorder('YXZ') (Euler.js:359-365) re-derives the angles from their quaternion and sets the quaternion
// from the new angles (the Euler change callback); e gets the next handle. A new Object3D has the order XYZ with
// zero angles, whose quaternion equals the YXZ one, so the YXZ formulas serve every entity.
func (g *G3d) register(e, parent *g3dEntity) int32 {
	if parent != nil {
		e.parent = parent
		parent.children = append(parent.children, e)
	}
	x, y, z := EulerFromQuat(QuatFromEuler(e.rot.X, e.rot.Y, e.rot.Z))
	e.rot = Vec3{x, y, z}
	e.quat = QuatFromEuler(x, y, z)
	g.last++
	e.h = g.last
	g.ents[e.h] = e
	if e.kind == "camera" {
		g.cameras = append(g.cameras, e.h)
	}
	return e.h
}

// forget drops handle h from the entity and camera tables (gfx3d-scene.js forget).
func (g *G3d) forget(h int32) {
	delete(g.ents, h)
	g.cameras = slices.DeleteFunc(g.cameras, func(c int32) bool { return c == h })
}

// free is FreeEntity (gfx3d-scene.js g.free): e leaves its parent, and every handle of its subtree is forgotten in
// three's traverse order.
func (g *G3d) free(e *g3dEntity) {
	var hs []int32
	var walk func(n *g3dEntity)
	walk = func(n *g3dEntity) {
		hs = append(hs, n.h)
		for _, c := range n.children {
			walk(c)
		}
	}
	walk(e)
	e.detach()
	for _, h := range hs {
		g.forget(h)
	}
}

// clearWorld is ClearWorld: every entity and texture is freed, in handle order; the handle counters stay.
func (g *G3d) clearWorld() {
	hs := make([]int32, 0, len(g.ents))
	for h := range g.ents {
		hs = append(hs, h)
	}
	slices.Sort(hs)
	for _, h := range hs {
		g.forget(h)
	}
	clear(g.memo)
	clear(g.textures)
}

// setQuat sets the quaternion and re-derives the angles, as three's quaternion change callback does
// (Object3D.js onQuaternionChange).
func (e *g3dEntity) setQuat(q Quat) {
	e.quat = q
	x, y, z := EulerFromQuat(q)
	e.rot = Vec3{x, y, z}
}

// world is matrixWorld after updateWorldMatrix(true, false) (Object3D.js:1225-1257): the parent's world matrix
// times the local matrix compose(position, quaternion, scale).
func (e *g3dEntity) world() Mat4 { return e.parentWorld().Mul(Compose(e.pos, e.quat, e.scale)) }

// parentWorld is the world matrix of e's parent; the scene's is the identity.
func (e *g3dEntity) parentWorld() Mat4 {
	if e.parent == nil {
		return g3dIdentity
	}
	return e.parent.world()
}

// under reports whether e is a or lies below a (the EntityParent cycle check, gfx3d-scene.js g.contains).
func (e *g3dEntity) under(a *g3dEntity) bool {
	for o := e; o != nil; o = o.parent {
		if o == a {
			return true
		}
	}
	return false
}

// detach removes e from its parent's children; e then hangs below the scene.
func (e *g3dEntity) detach() {
	if p := e.parent; p != nil {
		p.children = slices.DeleteFunc(p.children, func(c *g3dEntity) bool { return c == e })
		e.parent = nil
	}
}

// lookAt is gfx3d-scene.js g.lookAt, Object3D.lookAt with its camera and light branch for every kind
// (Object3D.js:694-734): -Z turns toward the world point t, then the parent's world rotation is divided out. The
// scene is a parent too; its world rotation is the identity.
func (e *g3dEntity) lookAt(t Vec3) {
	w := e.world()
	q := QuatFromRotationMatrix(LookAt(Vec3{w[12], w[13], w[14]}, t, Vec3{Y: 1}))
	p := QuatFromRotationMatrix(e.parentWorld().ExtractRotation())
	e.setQuat(p.Conjugate().Mul(q))
}

// worldRow runs the world, camera, pick and projection rows (93-115).
func (g *G3d) worldRow(idx int, a G3dArgs) G3dResult {
	bad := false
	switch idx {
	case IdxG3dRenderWorld:
		return g.render(a.I[0])
	case IdxG3dFog:
		near, far := a.F[0], a.F[1]
		bad = !(near >= 0) || math.IsNaN(far) || (far > 0 && far <= near)
	case IdxG3dFogDensity, IdxG3dEnvironment:
		bad = !(a.F[0] >= 0)
	case IdxG3dSun:
		bad = !(a.F[2] >= 1 && a.F[2] <= 20)
	case IdxG3dExposure:
		bad = !(a.F[0] > 0)
	case IdxG3dBloom:
		bad = !(a.F[0] >= 0 && a.F[1] >= 0 && a.F[1] <= 1 && a.F[2] >= 0)
	case IdxG3dClearWorld:
		g.clearWorld()
	case IdxG3dCreateCamera:
		if !g3dFOV(a.F[0]) {
			return g3dFail(5)
		}
		return g.top("camera")
	case IdxG3dCameraFOV:
		bad = g.get(a.I[0], "camera") == nil || !g3dFOV(a.F[0])
	case IdxG3dCameraRange:
		bad = g.get(a.I[0], "camera") == nil || !(a.F[0] > 0 && a.F[1] > a.F[0])
	case IdxG3dCameraOrtho:
		bad = g.get(a.I[0], "camera") == nil || !(a.F[0] >= 0)
	case IdxG3dCameraPick, IdxG3dCameraProject:
		bad = g.get(a.I[0], "camera") == nil
	}
	return g3dCheck(bad)
}

// render is RenderWorld: camera 0 is the newest live camera. Like gfx3d.js it opens the graphics screen.
func (g *G3d) render(h int32) G3dResult {
	if h == 0 {
		if len(g.cameras) == 0 {
			return g3dFail(5)
		}
		h = g.cameras[len(g.cameras)-1]
	}
	if g.get(h, "camera") == nil {
		return g3dFail(5)
	}
	g.md.open = true
	return G3dResult{}
}

// makeRow runs the rows that make, load, copy and free entities (116-130).
func (g *G3d) makeRow(idx int, a G3dArgs) G3dResult {
	switch idx {
	case IdxG3dCreatePivot:
		return g.top("pivot")
	case IdxG3dCreateCube:
		return g.top("mesh")
	case IdxG3dCreateSphere, IdxG3dCreateCylinder, IdxG3dCreateCone:
		if !g3dSegments(a.I[0]) {
			return g3dFail(5)
		}
		return g.top("mesh")
	case IdxG3dCreatePlane:
		if !(a.I[0] >= 1 && a.I[0] <= 256) {
			return g3dFail(5)
		}
		return g.top("mesh")
	case IdxG3dCreateTorus:
		if !(a.F[0] > 0 && a.F[0] < 1) || !g3dSegments(a.I[0]) {
			return g3dFail(5)
		}
		return g.top("mesh")
	case IdxG3dCreateMesh:
		return g.top("built")
	case IdxG3dLoadMesh:
		p := a.S[0]
		if !ValidAssetPath(p) || !g3dMeshExts[strings.ToLower(strings.TrimPrefix(path.Ext(p), "."))] {
			return g3dFail(52)
		}
		if _, ok := g.md.asset(p); !ok {
			return g3dFail(53)
		}
		return g.top("model")
	case IdxG3dFindChild:
		return g.findChild(a.I[0], a.S[0])
	case IdxG3dCopyEntity:
		return g.copyEntity(a.I[0])
	case IdxG3dFreeEntity:
		e := g.get(a.I[0], "")
		if e == nil {
			return g3dFail(5)
		}
		g.free(e)
		return G3dResult{}
	}
	return g.buildRow(idx, a)
}

// buildRow runs AddVertex, AddTriangle and VertexColor on a CreateMesh mesh; the model only counts.
func (g *G3d) buildRow(idx int, a G3dArgs) G3dResult {
	e := g.get(a.I[0], "built")
	if e == nil {
		return g3dFail(5)
	}
	n := int32(e.verts)
	switch idx {
	case IdxG3dAddVertex:
		if e.verts >= g3dMaxVerts {
			return g3dFail(7)
		}
		e.verts++
		return G3dResult{I: n}
	case IdxG3dAddTriangle:
		for _, v := range a.I[1:4] {
			if v < 0 || v >= n {
				return g3dFail(9)
			}
		}
		if e.tris >= g3dMaxTris {
			return g3dFail(7)
		}
		e.tris++
	case IdxG3dVertexColor:
		if a.I[1] < 0 || a.I[1] >= n {
			return g3dFail(9)
		}
	}
	return G3dResult{}
}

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

// copyEntity is CopyEntity: Object3D.clone of a pivot, mesh, model or child as a new top-level entity with the same
// local transform. Object3D.copy copies the quaternion, whose change callback re-derives the angles. A copy of a
// CreateMesh mesh is a plain mesh, and a copy of a child is a model.
func (g *G3d) copyEntity(h int32) G3dResult {
	e := g.get(h, "")
	if e == nil || g3dCopyKind[e.kind] == "" {
		return g3dFail(5)
	}
	if !g.room() {
		return g3dFail(7)
	}
	c := newG3dEntity(g3dCopyKind[e.kind])
	c.pos, c.scale, c.visible = e.pos, e.scale, e.visible
	c.setQuat(e.quat)
	return G3dResult{I: g.register(c, nil)}
}

// transformRow runs the transform rows of Part 0 §6.1 and the show, hide and read rows (131-148).
func (g *G3d) transformRow(idx int, a G3dArgs) G3dResult {
	e := g.get(a.I[0], "")
	if e == nil {
		return g3dFail(5)
	}
	switch idx {
	case IdxG3dPositionEntity:
		p := Vec3{a.F[0], a.F[1], a.F[2]}
		if a.I[1] != 0 && e.parent != nil {
			p = p.ApplyMat4(e.parent.world().Invert())
		}
		e.pos = p
	case IdxG3dMoveEntity:
		e.pos = e.pos.translate(Vec3{X: 1}, e.quat, a.F[0])
		e.pos = e.pos.translate(Vec3{Y: 1}, e.quat, a.F[1])
		e.pos = e.pos.translate(Vec3{Z: 1}, e.quat, a.F[2])
	case IdxG3dTranslateEntity:
		e.pos = Vec3{e.pos.X + a.F[0], e.pos.Y + a.F[1], e.pos.Z + a.F[2]}
	case IdxG3dRotateEntity:
		e.rot = Vec3{float64(a.F[0] * d2r), float64(a.F[1] * d2r), float64(a.F[2] * d2r)}
		e.quat = QuatFromEuler(e.rot.X, e.rot.Y, e.rot.Z)
	case IdxG3dTurnEntity:
		e.setQuat(e.quat.Mul(QuatFromEuler(float64(a.F[0]*d2r), float64(a.F[1]*d2r), float64(a.F[2]*d2r))))
	case IdxG3dScaleEntity:
		e.scale = Vec3{a.F[0], a.F[1], a.F[2]}
	case IdxG3dPointEntity:
		t := g.get(a.I[1], "")
		if t == nil {
			return g3dFail(5)
		}
		w := t.world()
		e.lookAt(Vec3{w[12], w[13], w[14]})
	case IdxG3dLookAt:
		e.lookAt(Vec3{a.F[0], a.F[1], a.F[2]})
	case IdxG3dEntityParent:
		return g.setParent(e, a.I[1], a.I[2] != 0)
	case IdxG3dShowEntity, IdxG3dHideEntity:
		e.visible = idx == IdxG3dShowEntity
	case IdxG3dEntityX, IdxG3dEntityY, IdxG3dEntityZ:
		axis := idx - IdxG3dEntityX
		if a.I[1] != 0 {
			return G3dResult{F: e.world()[12+axis]}
		}
		return G3dResult{F: [3]float64{e.pos.X, e.pos.Y, e.pos.Z}[axis]}
	case IdxG3dEntityPitch:
		return G3dResult{F: float64(e.rot.X * r2d)}
	case IdxG3dEntityYaw:
		return G3dResult{F: float64(e.rot.Y * r2d)}
	case IdxG3dEntityRoll:
		return G3dResult{F: float64(e.rot.Z * r2d)}
	case IdxG3dEntityDistance:
		b := g.get(a.I[1], "")
		if b == nil {
			return g3dFail(5)
		}
		wa, wb := e.world(), b.world()
		dx, dy, dz := wa[12]-wb[12], wa[13]-wb[13], wa[14]-wb[14]
		return G3dResult{F: math.Sqrt(float64(dx*dx) + float64(dy*dy) + float64(dz*dz))}
	}
	return G3dResult{}
}

// setParent is EntityParent (§6.1): parent 0 is the scene, and a parent inside e's subtree is error 5. keepWorld is
// Object3D.attach (Object3D.js:874-908): the local matrix becomes inverse(new parent world) times old parent world
// times local, decomposed. Otherwise Object3D.add keeps the local transform. Either way e becomes the last child.
func (g *G3d) setParent(e *g3dEntity, ph int32, keep bool) G3dResult {
	var p *g3dEntity
	if ph != 0 {
		if p = g.get(ph, ""); p == nil || p.under(e) {
			return g3dFail(5)
		}
	}
	if keep {
		to := g3dIdentity
		if p != nil {
			to = p.world()
		}
		m := to.Invert().Mul(e.parentWorld())
		pos, q, s := m.Mul(Compose(e.pos, e.quat, e.scale)).Decompose()
		e.pos, e.scale = pos, s
		e.setQuat(q)
	}
	e.detach()
	if p != nil {
		e.parent = p
		p.children = append(p.children, e)
	}
	return G3dResult{}
}

// lookRow runs the material rows of an entity and the texture rows (149-161). The model keeps no materials.
func (g *G3d) lookRow(idx int, a G3dArgs) G3dResult {
	switch idx {
	case IdxG3dLoadTexture:
		if !ValidAssetPath(a.S[0]) {
			return g3dFail(52)
		}
		if _, ok := g.md.asset(a.S[0]); !ok {
			return g3dFail(53)
		}
		return g.addTexture()
	case IdxG3dCreateTexture:
		if g.md.liveImage(a.I[0]) == nil {
			return g3dFail(5)
		}
		return g.addTexture()
	case IdxG3dTextureRepeat:
		return g3dCheck(!g.textures[a.I[0]] || !(a.F[0] > 0 && a.F[1] > 0))
	case IdxG3dFreeTexture:
		if !g.textures[a.I[0]] {
			return g3dFail(5)
		}
		delete(g.textures, a.I[0])
		return G3dResult{}
	}
	if g.get(a.I[0], "") == nil {
		return g3dFail(5)
	}
	switch idx {
	case IdxG3dEntityPBR:
		return g3dCheck(!(a.F[0] >= 0 && a.F[0] <= 1 && a.F[1] >= 0 && a.F[1] <= 1))
	case IdxG3dEntityEmissive:
		return g3dCheck(!(a.F[0] >= 0))
	case IdxG3dEntityAlpha:
		return g3dCheck(!(a.F[0] >= 0 && a.F[0] <= 1))
	case IdxG3dEntityTexture:
		return g3dCheck(!g3dSlots[strings.ToLower(a.S[0])] || !g.textureOrNone(a.I[1]))
	}
	return G3dResult{}
}

// addTexture issues the next texture handle unless 1,024 textures are live (7).
func (g *G3d) addTexture() G3dResult {
	if len(g.textures) >= g3dMaxTextures {
		return g3dFail(7)
	}
	g.lastTex++
	g.textures[g.lastTex] = true
	return G3dResult{I: g.lastTex}
}

// textureOrNone reports whether t is 0 or a live texture.
func (g *G3d) textureOrNone(t int32) bool { return t == 0 || g.textures[t] }

// fxRow runs the light, emitter, point and animation rows (162-175).
func (g *G3d) fxRow(idx int, a G3dArgs) G3dResult {
	switch idx {
	case IdxG3dCreateLight:
		k := strings.ToLower(a.S[0])
		if !g3dLightKinds[k] || (!(a.F[0] >= 0) && a.F[0] != -1) {
			return g3dFail(5)
		}
		if !g.room() {
			return g3dFail(7)
		}
		e := newG3dEntity("light")
		e.light = k
		if k == "hemisphere" {
			e.pos.Y = 1
		}
		return G3dResult{I: g.register(e, nil)}
	case IdxG3dCreateEmitter:
		if !(a.I[0] >= 1 && a.I[0] <= 20000) || !g.textureOrNone(a.I[1]) {
			return g3dFail(5)
		}
		return g.top("emitter")
	case IdxG3dCreatePoints:
		if !(a.F[0] > 0) {
			return g3dFail(5)
		}
		return g.top("points")
	}
	kind := ""
	switch {
	case idx <= IdxG3dLightShadow:
		kind = "light"
	case idx <= IdxG3dEmitBurst:
		kind = "emitter"
	case idx == IdxG3dAddPoint:
		kind = "points"
	}
	e := g.get(a.I[0], kind)
	if e == nil {
		return g3dFail(5)
	}
	switch idx {
	case IdxG3dLightColor:
		return g3dCheck(!(a.F[0] >= 0))
	case IdxG3dLightRange:
		return g3dCheck((e.light != "point" && e.light != "spot") || !(a.F[0] >= 0))
	case IdxG3dLightCone:
		return g3dCheck(e.light != "spot" || !(a.F[0] > 0 && a.F[0] <= 90) || !(a.F[1] >= 0 && a.F[1] <= 1))
	case IdxG3dLightShadow:
		size := a.I[2]
		pow2 := size >= 256 && size <= 4096 && size&(size-1) == 0
		return g3dCheck(e.light == "ambient" || e.light == "hemisphere" || !pow2)
	case IdxG3dEmitterRate:
		return g3dCheck(!(a.F[0] >= 0 && a.F[1] > 0))
	case IdxG3dEmitterMotion:
		return g3dCheck(!(a.F[1] >= 0 && a.F[1] <= 180))
	case IdxG3dEmitterLook:
		return g3dCheck(!(a.F[0] >= 0 && a.F[1] >= 0))
	case IdxG3dEmitBurst:
		return g3dCheck(a.I[1] < 0)
	case IdxG3dAddPoint:
		if e.points >= g3dMaxPoints {
			return g3dFail(7)
		}
		e.points++
	case IdxG3dAnimate:
		return g3dCheck(a.I[1] < -1)
	}
	return G3dResult{}
}
```

- [ ] **Step 7: Impact check for `Media`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Media" --direction upstream --repo .
```
Expected:
- `Media` is an ambiguous name: other packages have a `Media` type. Judge only the struct in `internal/wasbas/host/media.go`.
- The edit appends the unexported field `g3d` and adds the method `G3d`. No caller changes.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN: an added field can only break an unkeyed composite literal. Confirm that every literal is keyed or empty, then go on:

```bash
git grep -n "Media{" -- internal/wasbas
```
Expected: only keyed or empty literals, for example `&Media{clock: new(int64), …}` in `internal/wasbas/host/media.go`.

- [ ] **Step 8: Give `Media` its model**

Edit: `internal/wasbas/host/media.go`
Old:
```
	log cmdLog
	qb  qbState
}
```
New:
```
	log cmdLog
	qb  qbState
	g3d *G3d
}
```

Edit: `internal/wasbas/host/media.go`
Old:
```
func (md *Media) Record(name string, args []any) { md.log.record(name, args) }
```
New:
```
func (md *Media) Record(name string, args []any) { md.log.record(name, args) }

// G3d returns the run's 3D model (P6 Part 0 §6, contract B.9) and creates it on the first call.
func (md *Media) G3d() *G3d {
	if md.g3d == nil {
		md.g3d = &G3d{md: md, ents: map[int32]*g3dEntity{}, textures: map[int32]bool{}, memo: map[string]int32{}}
	}
	return md.g3d
}
```

- [ ] **Step 9: Run the test, gofmt and vet**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host -run '(?i)(G3dTransformsMatchThree)' -count=1 -v
gofmt -l internal/wasbas/host
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go vet ./internal/wasbas/host
```
Expected:
- The test prints `--- PASS: TestG3dTransformsMatchThree` and `ok  	aurago/internal/wasbas/host`.
- gofmt and vet print nothing.

A step that differs by more than 1e-9 means the operation order differs from three. Compare that op with the three lines cited in the doc comment of the Go function. Do not raise the tolerance.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): Go 3D model with a port of three's transform math" -- scripts/wasbas/g3d-capture.mjs internal/wasbas/host/testdata/g3d_transforms.json internal/wasbas/host/g3d_test.go internal/wasbas/host/g3dmath.go internal/wasbas/host/g3d.go internal/wasbas/host/media.go
```
Expected: detect-changes reports PARTIAL because of foreign dirty files; note that in the report. The commit names six paths.

### Task B5b: Physics and positional-sound model, and Phase 6 dispatch in the interpreter

**Files:**
- Create: `internal/wasbas/host/g3dphys.go`: the `wb_phys` rows and the positional `wb_snd` rows of the Go model.
- Modify: `internal/wasbas/host/g3d.go`: adds the field `bodies`, routes rows 176–193 in `Call` and drops a body in `forget`.
- Modify: `internal/wasbas/host/media.go`: `Media.G3d` creates the body map.
- Create: `internal/wasbas/interp/g3d.go`: `g3dCall`.
- Modify: `internal/wasbas/interp/hostcall.go`: sends Phase 6 rows to `g3dCall` before `mediaCall` (Part 0 §6.4).
- Test: `internal/wasbas/interp/g3d_test.go`

Minimal tests: one test, `TestG3dCall`. It runs one program at L1 and at L2 IDE-Run (chaos seed 1) and checks an i32 result, an f64 result, a stored velocity, an error 5 caught by `Try` and one command-log count. §13 gives B5 only the table test. This test is the smallest check that the dispatch works before B7. The `g3d_` cases of B7 cover everything else.

- [ ] **Step 1: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "hostCall" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "forget" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Call" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "G3d" --direction upstream --repo .
```

Expected:
- `hostCall` has two callers, `Run` (`interp/hostcall.go`) and `driver.complete` (`interp/l2.go`).
- `forget`, `Call` and `G3d` are common names. Judge only the WasBas entries in `internal/wasbas/host/g3d.go` and `media.go`. The index can predate B5a, so these symbols may come back UNKNOWN or not found. If so, confirm with a scoped search:
  ```bash
  git grep -n -E "\.forget\(|\.G3d\(\)|G3d\) Call" -- internal/wasbas
  ```
  Expected hits: only `host/g3d.go` (free, clearWorld, the method) and `host/g3d_test.go`.
- On HIGH or CRITICAL: stop and report.

- [ ] **Step 2: Write the failing test**

File: `internal/wasbas/interp/g3d_test.go`

```go
package interp

import "testing"

// TestG3dCall runs Phase 6 rows through g3dCall at L1 and at L2 IDE-Run (P6 Part 0 §6.4): an i32 and an f64 result,
// a velocity the model stored, an error 5 caught by Try, and the command log.
func TestG3dCall(t *testing.T) {
	src := joinLines(
		"Dim c As Integer = CreateCube()",
		"PositionEntity c, 1.25, 0, 0",
		"AddBody c, \"dynamic\", \"box\"",
		"SetVelocity c, 0, 2.5, 0",
		"Print c & \" \" & EntityX(c) & \" \" & VelocityY(c)",
		"Try",
		"    RemoveBody 99",
		"Catch e As RuntimeError",
		"    Print \"error \" & e.Number",
		"End Try")
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.Stdout != "1 1.25 2.5\nerror 5\n" || r.Log.Counts["wb_phys.add_body"] != 1 {
			t.Errorf("run %d: stop %s stdout %q counts %v error %+v internal %q", i, r.Stop, r.Stdout, r.Log.Counts, r.Error, r.Internal)
		}
	}
}
```

- [ ] **Step 3: Run the test and see it fail**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/interp -run '(?i)TestG3dCall' -count=1 -v
```

Expected: `--- FAIL: TestG3dCall`. Run 0 and run 1 both stop `internal` with `host import wb_g3d.create_cube cannot run at L1` (run 1: `at L2`).

- [ ] **Step 4: Create the physics and sound model**

File: `internal/wasbas/host/g3dphys.go`

```go
package host

import "strings"

// The wb_phys model and the positional wb_snd rows of the Go machine (P6 Part 0 §5.2-§5.3, §6.3, contract B.9). Like
// physics.js and audio.js in model mode (host.g3dModel) it checks every row as they do and records the bodies with
// their velocities, but it never simulates: PhysicsGravity, PhysicsStep and ApplyImpulse have no effect, BodySleeping
// is False, CollisionCount is 0, and CollisionA, CollisionB and CollisionSpeed raise 9. EmitSound and SoundListener
// only check their arguments.

// g3dBodyKinds are the AddBody kinds (physics.js KINDS).
var g3dBodyKinds = map[string]bool{"dynamic": true, "static": true, "kinematic": true}

// g3dShapes are the AddBody shapes (physics.js SHAPES).
var g3dShapes = map[string]bool{"box": true, "sphere": true, "capsule": true, "cylinder": true, "cone": true, "hull": true, "mesh": true}

// g3dShaped are the entity kinds with geometry for a collider (physics.js SHAPED).
var g3dShaped = map[string]bool{"mesh": true, "built": true, "model": true}

// g3dBody is the body record of one entity. The model keeps only the velocity of the last SetVelocity.
type g3dBody struct {
	vel Vec3
}

// physRow runs the physics rows (176-191) and the positional sound rows (192-193). A body belongs to a live entity:
// forget drops it together with its entity, as physics.js entityFreed does.
func (g *G3d) physRow(idx int, a G3dArgs) G3dResult {
	switch idx {
	case IdxPhysGravity, IdxPhysStep, IdxPhysCollisionCount:
		return G3dResult{}
	case IdxPhysAddBody:
		return g.addBody(a.I[0], strings.ToLower(a.S[0]), strings.ToLower(a.S[1]), a.F[0])
	case IdxPhysCollisionA, IdxPhysCollisionB, IdxPhysCollisionSpeed:
		return g3dFail(9)
	case IdxSndEmitSound:
		return g3dCheck(!g.md.sounds[a.I[0]] || g.ents[a.I[1]] == nil)
	case IdxSndSoundListener:
		return g3dCheck(a.I[0] != 0 && g.ents[a.I[0]] == nil)
	}
	b := g.bodies[a.I[0]]
	if b == nil {
		return g3dFail(5)
	}
	switch idx {
	case IdxPhysRemoveBody:
		delete(g.bodies, a.I[0])
	case IdxPhysBodyMaterial, IdxPhysBodyDamping:
		return g3dCheck(!(a.F[0] >= 0 && a.F[1] >= 0))
	case IdxPhysSetVelocity:
		b.vel = Vec3{a.F[0], a.F[1], a.F[2]}
	case IdxPhysVelocityX:
		return G3dResult{F: b.vel.X}
	case IdxPhysVelocityY:
		return G3dResult{F: b.vel.Y}
	case IdxPhysVelocityZ:
		return G3dResult{F: b.vel.Z}
	}
	return G3dResult{}
}

// addBody is AddBody (physics.js add_body). Error 5: a dead handle, an unknown kind or shape, a second body, an
// entity below a parent, a dynamic mesh shape, a mass that is not above 0, or an entity without geometry.
func (g *G3d) addBody(h int32, kind, shape string, mass float64) G3dResult {
	e := g.ents[h]
	if e == nil || !g3dBodyKinds[kind] || !g3dShapes[shape] || g.bodies[h] != nil || e.parent != nil {
		return g3dFail(5)
	}
	if (kind == "dynamic" && shape == "mesh") || !(mass > 0) || !g3dShaped[e.kind] {
		return g3dFail(5)
	}
	g.bodies[h] = &g3dBody{}
	return G3dResult{}
}
```

- [ ] **Step 5: Give the model its body table and route rows 176–193**

Edit: `internal/wasbas/host/g3d.go`

Old:
```go
// G3d is the 3D model of one run (Media.G3d). The handle counters start at 1 and never reuse a number; cameras
// lists the live cameras, oldest first; memo maps "entity:lower-case name" to a FindChild placeholder.
type G3d struct {
	md       *Media
	ents     map[int32]*g3dEntity
	last     int32
	textures map[int32]bool
	lastTex  int32
	cameras  []int32
	memo     map[string]int32
}
```
New:
```go
// G3d is the 3D model of one run (Media.G3d). The handle counters start at 1 and never reuse a number; cameras
// lists the live cameras, oldest first; memo maps "entity:lower-case name" to a FindChild placeholder; bodies holds
// the physics bodies by entity handle (g3dphys.go).
type G3d struct {
	md       *Media
	ents     map[int32]*g3dEntity
	last     int32
	textures map[int32]bool
	lastTex  int32
	cameras  []int32
	memo     map[string]int32
	bodies   map[int32]*g3dBody
}
```

Edit: `internal/wasbas/host/g3d.go`

Old:
```go
// Call runs registry row idx, a wb_g3d row, with the arguments a (§5.1, §6.3); any other row gives the zero result.
func (g *G3d) Call(idx int, a G3dArgs) G3dResult {
```
New:
```go
// Call runs registry row idx, a Phase 6 row (wb_g3d, wb_phys or a positional wb_snd row), with the arguments a
// (§5.1-§5.3, §6.3); any other row gives the zero result.
func (g *G3d) Call(idx int, a G3dArgs) G3dResult {
```

Edit: `internal/wasbas/host/g3d.go`

Old:
```go
	case idx <= IdxG3dAnimationCount:
		return g.fxRow(idx, a)
	}
```
New:
```go
	case idx <= IdxG3dAnimationCount:
		return g.fxRow(idx, a)
	case idx <= IdxSndSoundListener:
		return g.physRow(idx, a)
	}
```

Edit: `internal/wasbas/host/g3d.go`

Old:
```go
// forget drops handle h from the entity and camera tables (gfx3d-scene.js forget).
func (g *G3d) forget(h int32) {
	delete(g.ents, h)
	g.cameras = slices.DeleteFunc(g.cameras, func(c int32) bool { return c == h })
}
```
New:
```go
// forget drops handle h from the entity and camera tables and drops its body (gfx3d-scene.js forget, physics.js
// entityFreed).
func (g *G3d) forget(h int32) {
	delete(g.ents, h)
	delete(g.bodies, h)
	g.cameras = slices.DeleteFunc(g.cameras, func(c int32) bool { return c == h })
}
```

Edit: `internal/wasbas/host/media.go`

Old:
```go
		md.g3d = &G3d{md: md, ents: map[int32]*g3dEntity{}, textures: map[int32]bool{}, memo: map[string]int32{}}
```
New:
```go
		md.g3d = &G3d{md: md, ents: map[int32]*g3dEntity{}, textures: map[int32]bool{}, memo: map[string]int32{}, bodies: map[int32]*g3dBody{}}
```

- [ ] **Step 6: Create the interpreter dispatch**

File: `internal/wasbas/interp/g3d.go`

```go
package interp

import (
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// g3dCall performs one Phase 6 import on the 3D model of mc.Media (P6 Part 0 §6.4, contract B.9): the wb_g3d and
// wb_phys rows and the positional wb_snd rows. It reports false for any other import. Like mediaCall it records the
// call first, through Media.Record, which rounds the f64 arguments (P6-11). The model gets the BASIC arguments by
// type, without the statement id. An error of a Stmt row is raised at the statement id or, in a catchable module,
// recorded for wb.err_take (stmtValue); the result is then 0.
func (it *interp) g3dCall(mc *host.Machine, h *ir.HostImport, args []any) ([]any, bool) {
	if h.Registry < 0 || h.Registry >= len(host.Registry) || host.Registry[h.Registry].Phase != 6 {
		return nil, false
	}
	row := host.Registry[h.Registry]
	mc.Media.Record(h.FullName(), logArgs(h.Registry, args))
	n := len(row.Params)
	if row.Stmt {
		n--
	}
	var a host.G3dArgs
	for i, t := range row.Params[:n] {
		switch t {
		case host.VF64:
			a.F = append(a.F, argF64(args, i))
		case host.VStr:
			a.S = append(a.S, argStr(args, i))
		default:
			a.I = append(a.I, argI32(args, i))
		}
	}
	r := mc.Media.G3d().Call(h.Registry, a)
	if r.Err != 0 {
		it.stmtValue(0, r.Err, args)
		r = host.G3dResult{}
	}
	switch {
	case len(row.Results) == 0:
		return nil, true
	case row.Results[0] == host.VF64:
		return []any{r.F}, true
	}
	return resI32(r.I), true
}
```

Edit: `internal/wasbas/interp/hostcall.go`

Old:
```go
	default:
		if res, ok := it.mediaCall(mc, h, args); ok {
			return res
		}
```
New:
```go
	default:
		if res, ok := it.g3dCall(mc, h, args); ok {
			return res
		}
		if res, ok := it.mediaCall(mc, h, args); ok {
			return res
		}
```

- [ ] **Step 7: Run the tests, gofmt and vet**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/interp -run '(?i)TestG3dCall' -count=1 -v
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host ./internal/wasbas/interp -count=1
gofmt -l internal/wasbas/host internal/wasbas/interp
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go vet ./internal/wasbas/host ./internal/wasbas/interp
```

Expected:
- `--- PASS: TestG3dCall`.
- `ok` for both packages. `TestG3dTransformsMatchThree` stays green.
- gofmt and vet print nothing.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): model the P6 physics and positional sound rows and dispatch Phase 6 in the interpreter" -- internal/wasbas/host/g3dphys.go internal/wasbas/host/g3d.go internal/wasbas/host/media.go internal/wasbas/interp/g3d.go internal/wasbas/interp/g3d_test.go internal/wasbas/interp/hostcall.go
```

Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report). The commit names 6 paths.

### Task B6: Prelude `g3d.bas` with the six 3D classes

**Files:**
- Create: `internal/wasbas/prelude/g3d.bas`
- Modify: `internal/wasbas/prelude/prelude.go`: embeds the file and lists the module with its Public names.
- Modify: `internal/wasbas/prelude/prelude_test.go`: adds `uses["g3d"]`. `TestModulesCompile` wants one program for every module, so without this entry the new module breaks it (fix what you break).
- Test: `internal/wasbas/prelude/g3d_test.go`

Minimal tests:
- `TestG3dClasses`: the `uses["g3d"]` program, which touches all six classes, compiles at L1 and builds for IDE-Run, and a program with its own `Class Light` still compiles.
- `TestModulesCompile`, which now also covers g3d: no diagnostics, module key `@prelude/g3d`, a `Public Class` for every name.

**Name check (coordinator note):**
- **`.bas` files.** No `.bas` under `internal/wasbas/testdata` or `internal/wasbas/examples` uses `Entity`, `Mesh`, `Camera3D`, `Light`, `Material` or `Texture` as an identifier.
  - The word appears only in comments or string literals, in 12 files:
    - the demos `adventure`, `breaker`, `qb-metaballs`, `qb-ripples`, `qb-starlight`, `qb-tunnel`, `raytracer` (`main.bas`, `scene.bas`), `sortlab` and `voxelflight/colours.bas`;
    - `testdata/conformance/gen_literal_types.bas` (the string `"light"`);
    - `testdata/conformance/qb_demo_depth_sort.bas` (a comment).
  - The inclusion scan reads only `*ast.Ident` nodes (`sema/prelude.go` `scanIdents`), so none of these files pulls `g3d.bas` in.
- **The manual.** `documentation/wasbas-manual` has no `.bas` files. Its examples are Markdown code blocks, and `manual.TestExamples` runs them. Four of them use `Light` as an identifier, so they will now pull `g3d.bas` into their compile:
  - `documentation/wasbas-manual/en/06-decisions.md:640`: `Dim light As String = "yellow"`
  - `documentation/wasbas-manual/en/32-classes.md:94`: `Public Light As New Lamp`, a field of the user class `Room`
  - `documentation/wasbas-manual/en/35-enums-operators.md:508`: `Enum Light`
  - `documentation/wasbas-manual/en/ref/c.md:1206`: `Enum Light`
- **Expected effect on those four.** Their behaviour should not change:
  - The user's declarations win, by the lookup order of `sema/prelude.go`.
  - The L2 pipeline drops the unused prelude members (`resume.pruneUnreachable`).
  - Codegen imports only the hosts that are still called (`codegen/imports.go` `planImports`). Their wasm therefore imports no `wb_g3d`, and the runner loads no 3D files.
  - The only cost is parsing and checking `g3d.bas` at compile time. The `Material.Map` field mentions `Map`, so `collections.bas` comes along too; its generic templates are dropped (`preludeBody`).
  - Step 7 runs `TestExamples` to prove this.
  - Part 0 §16 says "the repo corpus has no such identifiers". That holds for the `.bas` corpus, not for these four manual examples.

- [ ] **Step 1: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Modules" --direction upstream --repo .
```

Expected: `Modules` is a common name. Judge only `internal/wasbas/prelude/prelude.go`. Its callers are `sema` `preludeModules`, `manual.PreludeNames` and the prelude tests. On HIGH or CRITICAL: stop and report. On UNKNOWN: confirm with `git grep -n "prelude.Modules()" -- internal/wasbas` and go on.

- [ ] **Step 2: Confirm the name check**

```bash
git grep -l -i -w -E "entity|mesh|camera3d|light|material|texture" -- "internal/wasbas/testdata/*.bas" "internal/wasbas/examples/*.bas"
git ls-files "documentation/wasbas-manual/*.bas"
git grep -n -E "^(Dim light |    Public Light |Enum Light)" -- documentation/wasbas-manual
```

Expected:
- The first command lists exactly the 12 files named above.
- The second command prints nothing.
- The third command prints the four manual lines named above.
- If a file appears that is not listed above, open it. If it uses one of the six names as an identifier, stop and report.

- [ ] **Step 3: Write the failing tests**

Edit: `internal/wasbas/prelude/prelude_test.go`

Old:
```go
		"Print r.Number; r.Message; x.Message\n",
	"qb": "'$DIALECT: QB\n" +
```
New:
```go
		"Print r.Number; r.Message; x.Message\n",
	"g3d": "Dim cam As New Camera3D(70)\n" +
		"Dim box As Mesh = Mesh.Cube()\n" +
		"Dim lamp As New Light(\"point\", &HFFCC88, 40)\n" +
		"Dim mat As New Material()\n" +
		"Dim pivot As New Entity(CreatePivot())\n" +
		"mat.Map = Texture.FromImage(CreateImage(4, 4))\n" +
		"mat.ApplyTo(box)\n" +
		"box.Parent(pivot)\n" +
		"lamp.Reach(12)\n" +
		"cam.Position(0, 1, 5)\n" +
		"cam.Render()\n" +
		"Print box.WorldX(); lamp.Handle\n",
	"qb": "'$DIALECT: QB\n" +
```

File: `internal/wasbas/prelude/g3d_test.go`

```go
package prelude_test

import (
	"context"
	"testing"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// TestG3dClasses checks the 3D classes of g3d.bas (P6 Part 0 §5.4, §13 B6): the g3d program of uses, which touches
// every class, compiles at L1 and builds for IDE-Run, and a program with its own Class Light still compiles because
// a user declaration wins over a prelude class.
func TestG3dClasses(t *testing.T) {
	ctx := context.Background()
	if r := compiler.IR(ctx, project.Single("main.bas", uses["g3d"]), ir.L1, ir.ProfileNone); diag.HasErrors(r.Diagnostics) || r.Module == nil {
		t.Errorf("L1:\n%s", render(r.Diagnostics))
	}
	if b := compiler.Build(ctx, project.Single("main.bas", uses["g3d"]), ir.ProfileIDERun); diag.HasErrors(b.Diagnostics) || b.Wasm == nil {
		t.Errorf("IDE-Run:\n%s", render(b.Diagnostics))
	}
	own := "Class Light\n    Public Watts As Integer = 40\nEnd Class\nDim lamp As New Light()\nlamp.Watts += 20\nPrint lamp.Watts\n"
	if r := compiler.IR(ctx, project.Single("main.bas", own), ir.L1, ir.ProfileNone); diag.HasErrors(r.Diagnostics) || r.Module == nil {
		t.Errorf("own Class Light:\n%s", render(r.Diagnostics))
	}
}
```

- [ ] **Step 4: Run the tests and see them fail**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/prelude -run '(?i)TestG3dClasses' -count=1 -v
```

Expected: `--- FAIL: TestG3dClasses`. The `L1:` and `IDE-Run:` messages list unknown-name errors for `Camera3D`, `Mesh`, `Light`, `Material`, `Entity` and `Texture`. The `own Class Light` program already compiles.

- [ ] **Step 5: Create the prelude module**

File: `internal/wasbas/prelude/g3d.bas`

```basic
' g3d.bas: the 3D classes of the prelude (P6 Part 0 section 5.4). Every member calls its builtin directly. No member
' is Overridable, so the L2 pipeline drops the members a program does not call.
Public Class Texture
    Private h As Integer
    Sub New(handle As Integer)
        h = handle
    End Sub
    Public Shared Function Load(path As String) As Texture
        Return New Texture(LoadTexture(path))
    End Function
    Public Shared Function FromImage(image As Integer) As Texture
        Return New Texture(CreateTexture(image))
    End Function
    ReadOnly Property Handle As Integer
        Get
            Return h
        End Get
    End Property
    Sub Repeat(u As Double, v As Double)
        TextureRepeat h, u, v
    End Sub
    Sub Free()
        FreeTexture h
    End Sub
End Class

Public Class Entity
    Protected h As Integer
    Sub New(handle As Integer)
        h = handle
    End Sub
    ReadOnly Property Handle As Integer
        Get
            Return h
        End Get
    End Property
    Sub Position(x As Double, y As Double, z As Double, Optional global As Boolean = False)
        PositionEntity h, x, y, z, global
    End Sub
    Sub Move(x As Double, y As Double, z As Double)
        MoveEntity h, x, y, z
    End Sub
    Sub Forward(distance As Double)
        MoveEntity h, 0, 0, -distance
    End Sub
    Sub Rotate(p As Double, y As Double, r As Double)
        RotateEntity h, p, y, r
    End Sub
    Sub Turn(p As Double, y As Double, r As Double)
        TurnEntity h, p, y, r
    End Sub
    Sub Scale(x As Double, y As Double, z As Double)
        ScaleEntity h, x, y, z
    End Sub
    Sub PointAt(target As Entity)
        PointEntity h, target.Handle
    End Sub
    Sub Face(x As Double, y As Double, z As Double)
        LookAt h, x, y, z
    End Sub
    Sub Parent(p As Entity, Optional keepWorld As Boolean = True)
        Dim ph As Integer = 0
        If p IsNot Nothing Then ph = p.Handle
        EntityParent h, ph, keepWorld
    End Sub
    Sub Show()
        ShowEntity h
    End Sub
    Sub Hide()
        HideEntity h
    End Sub
    Sub Free()
        FreeEntity h
    End Sub
    ReadOnly Property X As Double
        Get
            Return EntityX(h)
        End Get
    End Property
    ReadOnly Property Y As Double
        Get
            Return EntityY(h)
        End Get
    End Property
    ReadOnly Property Z As Double
        Get
            Return EntityZ(h)
        End Get
    End Property
    ReadOnly Property Pitch As Double
        Get
            Return EntityPitch(h)
        End Get
    End Property
    ReadOnly Property Yaw As Double
        Get
            Return EntityYaw(h)
        End Get
    End Property
    ReadOnly Property Roll As Double
        Get
            Return EntityRoll(h)
        End Get
    End Property
    Function WorldX() As Double
        Return EntityX(h, True)
    End Function
    Function WorldY() As Double
        Return EntityY(h, True)
    End Function
    Function WorldZ() As Double
        Return EntityZ(h, True)
    End Function
    Function DistanceTo(other As Entity) As Double
        Return EntityDistance(h, other.Handle)
    End Function
    Function Child(name As String) As Entity
        Dim c As Integer = FindChild(h, name)
        If c = 0 Then Return Nothing
        Return New Entity(c)
    End Function
    Sub SetColor(c As Integer)
        EntityColor h, c
    End Sub
    Sub SetPBR(m As Double, r As Double)
        EntityPBR h, m, r
    End Sub
    Sub SetEmissive(c As Integer, Optional i As Double = 1)
        EntityEmissive h, c, i
    End Sub
    Sub SetAlpha(a As Double)
        EntityAlpha h, a
    End Sub
    Sub SetTexture(t As Texture, Optional slot As String = "color")
        Dim th As Integer = 0
        If t IsNot Nothing Then th = t.Handle
        EntityTexture h, th, slot
    End Sub
    Sub SetShadows(cast As Boolean, Optional receive As Boolean = True)
        EntityShadow h, cast, receive
    End Sub
    Sub Body(kind As String, shape As String, Optional mass As Double = 1)
        AddBody h, kind, shape, mass
    End Sub
    Sub Push(x As Double, y As Double, z As Double)
        ApplyImpulse h, x, y, z
    End Sub
    Sub Velocity(x As Double, y As Double, z As Double)
        SetVelocity h, x, y, z
    End Sub
    ReadOnly Property VX As Double
        Get
            Return VelocityX(h)
        End Get
    End Property
    ReadOnly Property VY As Double
        Get
            Return VelocityY(h)
        End Get
    End Property
    ReadOnly Property VZ As Double
        Get
            Return VelocityZ(h)
        End Get
    End Property
    ReadOnly Property Sleeping As Boolean
        Get
            Return BodySleeping(h)
        End Get
    End Property
    Sub Emit(sound As Integer, Optional volume As Double = 1, Optional pitch As Double = 1, Optional looped As Boolean = False)
        EmitSound sound, h, volume, pitch, looped
    End Sub
End Class

Public Class Mesh
    Inherits Entity
    Sub New(handle As Integer)
        MyBase.New(handle)
    End Sub
    Public Shared Function Cube() As Mesh
        Return New Mesh(CreateCube())
    End Function
    Public Shared Function Sphere(Optional segments As Integer = 24) As Mesh
        Return New Mesh(CreateSphere(segments))
    End Function
    Public Shared Function Cylinder(Optional segments As Integer = 24) As Mesh
        Return New Mesh(CreateCylinder(segments))
    End Function
    Public Shared Function Cone(Optional segments As Integer = 24) As Mesh
        Return New Mesh(CreateCone(segments))
    End Function
    Public Shared Function Plane(Optional divisions As Integer = 1) As Mesh
        Return New Mesh(CreatePlane(divisions))
    End Function
    Public Shared Function Torus(Optional thickness As Double = 0.25, Optional segments As Integer = 32) As Mesh
        Return New Mesh(CreateTorus(thickness, segments))
    End Function
    Public Shared Function Load(path As String) As Mesh
        Return New Mesh(LoadMesh(path))
    End Function
    Public Shared Function Build() As Mesh
        Return New Mesh(CreateMesh())
    End Function
    Function Vertex(x As Double, y As Double, z As Double, Optional u As Double = 0, Optional v As Double = 0) As Integer
        Return AddVertex(h, x, y, z, u, v)
    End Function
    Sub Triangle(a As Integer, b As Integer, c As Integer)
        AddTriangle h, a, b, c
    End Sub
    Function Copy() As Mesh
        Return New Mesh(CopyEntity(h))
    End Function
    Sub Play(clip As Integer, Optional speed As Double = 1)
        Animate h, clip, speed
    End Sub
End Class

Public Class Camera3D
    Inherits Entity
    Sub New(Optional fov As Double = 60)
        MyBase.New(CreateCamera(fov))
    End Sub
    Sub Zoom(fov As Double)
        CameraFOV h, fov
    End Sub
    Sub Range(near As Double, far As Double)
        CameraRange h, near, far
    End Sub
    Sub Ortho(height As Double)
        CameraOrtho h, height
    End Sub
    Function Pick(x As Double, y As Double) As Integer
        Return CameraPick(h, x, y)
    End Function
    Sub Render()
        RenderWorld h
    End Sub
    Sub Listen()
        SoundListener h
    End Sub
End Class

Public Class Light
    Inherits Entity
    Sub New(kind As String, Optional color As Integer = &HFFFFFF, Optional intensity As Double = -1)
        MyBase.New(CreateLight(kind, color, intensity))
    End Sub
    Sub Tint(color As Integer, intensity As Double, Optional ground As Integer = 0)
        LightColor h, color, intensity, ground
    End Sub
    Sub Reach(distance As Double)
        LightRange h, distance
    End Sub
    Sub Cone(angle As Double, Optional penumbra As Double = 0.2)
        LightCone h, angle, penumbra
    End Sub
    Sub CastShadows(Optional size As Integer = 1024, Optional range As Double = 20)
        LightShadow h, True, size, range
    End Sub
End Class

Public Class Material
    Public Color As Integer = &HFFFFFF
    Public Metalness As Double = 0
    Public Roughness As Double = 0.5
    Public Emissive As Integer = 0
    Public Glow As Double = 1
    Public Alpha As Double = 1
    Public Map As Texture = Nothing
    Sub New()
    End Sub
    Sub ApplyTo(e As Entity)
        Dim th As Integer = 0
        If Me.Map IsNot Nothing Then th = Me.Map.Handle
        EntityColor e.Handle, Me.Color
        EntityPBR e.Handle, Me.Metalness, Me.Roughness
        EntityEmissive e.Handle, Me.Emissive, Me.Glow
        EntityAlpha e.Handle, Me.Alpha
        EntityTexture e.Handle, th
    End Sub
End Class
```

- [ ] **Step 6: Register the module**

Edit: `internal/wasbas/prelude/prelude.go`

Old:
```go
//go:embed qbsound.bas
var qbsoundText string
```
New:
```go
//go:embed qbsound.bas
var qbsoundText string

//go:embed g3d.bas
var g3dText string
```

Edit: `internal/wasbas/prelude/prelude.go`

Old:
```go
		{Name: "qbsound", Path: "@prelude/qbsound.bas", Text: qbsoundText, Need: ast.QBNeedSound},
	}
}
```
New:
```go
		{Name: "qbsound", Path: "@prelude/qbsound.bas", Text: qbsoundText, Need: ast.QBNeedSound},
		{Name: "g3d", Path: "@prelude/g3d.bas", Text: g3dText, Names: []string{"Entity", "Mesh", "Camera3D", "Light", "Material", "Texture"}},
	}
}
```

- [ ] **Step 7: Run the tests, gofmt and vet**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/prelude -run '(?i)(TestG3dClasses|TestModulesCompile|TestInclusionScan)' -count=1 -v
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/sema ./internal/wasbas/diag ./internal/wasbas/prelude -count=1
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/manual -count=1
gofmt -l internal/wasbas/prelude
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go vet ./internal/wasbas/prelude
```

Expected:
- First command: three `--- PASS` lines. `TestModulesCompile` now also checks `g3d`.
- Second command: `ok` for the three packages.
- Third command: `ok` for `manual`. `TestExamples` covers the four `Light` examples named above. `TestCoverage` only logs, because coverage is partial.
- gofmt and vet print nothing.
- If one of the four manual examples fails, stop and report its error. That would mean a prelude class overrides a user name.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add the g3d prelude classes Entity, Mesh, Camera3D, Light, Material and Texture" -- internal/wasbas/prelude/g3d.bas internal/wasbas/prelude/prelude.go internal/wasbas/prelude/prelude_test.go internal/wasbas/prelude/g3d_test.go
```

Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report). The commit names 4 paths.

### Task B7: `g3d_` conformance cases

**Files:**
- Create: `internal/wasbas/testdata/conformance/g3d_transforms.bas` and `.out`
- Create: `internal/wasbas/testdata/conformance/g3d_handles.bas` and `.out`
- Create: `internal/wasbas/testdata/conformance/g3d_classes.bas` and `.out`
- Create: `internal/wasbas/testdata/conformance/g3d_model.bas` and `.out`
- Modify: `internal/wasbas/conformance/conformance.go`: adds `"g3d_"` to `Prefixes`, because `Load` rejects a case name without a known prefix.

Minimal tests: the four cases (§13 B7). Go `TestConformance` runs each case at L0, L1, L2 IDE-Run (chaos seeds 1–3) and L2 Release, and builds it for all three profiles. `npm run test:wasbas` runs the wasm builds in Node model mode and compares them with the `.out` file and with the interpreter. The Node side needs no change: `wasbas-dev build-suite` loads the whole corpus, and `runModule` loads the 3D files on demand with `g3dModel` true.

How the `.out` values arise. All values were derived by hand and chosen far from rounding edges and from the ±180° branch cut:
- `g3d_transforms`:
  - yaw 90 sends local −Z to world −X;
  - `Ry(90)·Rx(30)` reads back as pitch 30, yaw 90, roll 0 in YXZ;
  - `Rx(30)·Ry(90)` reads back as pitch 0, yaw 90, roll 30. Under XYZ the reading would differ, so this case pins the order (D7).
  - The parent is at (10, 0, 0) with yaw 90 and scale 2. Local (0, 0, −1) gives world (8, 0, 0), and world (4, 1, 0) gives local (0, 0.5, −3).
  - `PointEntity` toward (3, 4, 0) gives pitch asin(0.8) = 53.13 and yaw −90.
- `g3d_handles`: handles 1, 2, 3, then 4 after a free, and 7 after `ClearWorld` (the counters continue). 1,024 textures succeed, the next one is error 7, and texture handles also continue.
- `g3d_model`: the §6.3 values. There are no assets, so loads give 53, or 52 for the `.fbx` extension. The paths are variables, so WB6006 does not apply.
- `g3d_classes`: the same transforms through the prelude classes. Handles: camera 1, box 2, hub 3, sun 4, texture 1, built mesh 5, copy 6, child 7.

If the Go interpreter and Node disagree on a value, the two models differ: fix the model by Part 0 §6 and never the `.out` file. If both engines agree on a value that differs from the `.out` file, stop and report the line.

- [ ] **Step 1: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Prefixes" --direction upstream --repo .
```

Expected: `Prefixes` in `internal/wasbas/conformance/conformance.go` is used by `Prefix` and `loadCase`. On HIGH or CRITICAL: stop and report. On UNKNOWN: confirm with `git grep -n "Prefixes" -- internal/wasbas` and go on.

- [ ] **Step 2: Write the four cases**

File: `internal/wasbas/testdata/conformance/g3d_transforms.bas`

```basic
' g3d_transforms: positions, moves, turns, YXZ angles, parents and world reads of the 3D model, printed x1000
Sub P(t As String, v As Double)
    Print t & " " & CLng(v * 1000)
End Sub
Dim a As Integer = CreatePivot()
PositionEntity a, 1.5, -2, 0.25
P "pos x", EntityX(a)
P "pos y", EntityY(a)
P "pos z", EntityZ(a)
RotateEntity a, 0, 90, 0
MoveEntity a, 0, 0, -2
P "move x", EntityX(a)
P "move z", EntityZ(a)
TranslateEntity a, 0.5, 1, 0
P "translate x", EntityX(a)
P "translate y", EntityY(a)
TurnEntity a, 0, -60, 0
P "turn yaw", EntityYaw(a)
Dim b As Integer = CreateCube()
RotateEntity b, 0, 90, 0
TurnEntity b, 30, 0, 0
P "b pitch", EntityPitch(b)
P "b yaw", EntityYaw(b)
P "b roll", EntityRoll(b)
Dim c As Integer = CreateCube()
RotateEntity c, 30, 0, 0
TurnEntity c, 0, 90, 0
P "c pitch", EntityPitch(c)
P "c yaw", EntityYaw(c)
P "c roll", EntityRoll(c)
Dim hub As Integer = CreatePivot()
PositionEntity hub, 10, 0, 0
RotateEntity hub, 0, 90, 0
ScaleEntity hub, 2, 2, 2
Dim k As Integer = CreateSphere()
EntityParent k, hub, False
PositionEntity k, 0, 0, -1
P "child world x", EntityX(k, True)
P "child world z", EntityZ(k, True)
P "child local z", EntityZ(k)
PositionEntity k, 4, 1, 0, True
P "global x", EntityX(k)
P "global y", EntityY(k)
P "global z", EntityZ(k)
EntityParent k, 0
P "detached x", EntityX(k)
P "detached y", EntityY(k)
P "detached yaw", EntityYaw(k)
Dim q As Integer = CreatePivot()
PositionEntity q, 3, 4, 0
Dim r As Integer = CreatePivot()
P "distance", EntityDistance(q, r)
LookAt r, 1, 0, 0
P "look yaw", EntityYaw(r)
LookAt r, 0, -1, -1
P "look pitch", EntityPitch(r)
PointEntity r, q
P "point pitch", EntityPitch(r)
P "point yaw", EntityYaw(r)
```

File: `internal/wasbas/testdata/conformance/g3d_transforms.out`

```text
pos x 1500
pos y -2000
pos z 250
move x -500
move z 250
translate x 0
translate y -1000
turn yaw 30000
b pitch 30000
b yaw 90000
b roll 0
c pitch 0
c yaw 90000
c roll 30000
child world x 8000
child world z 0
child local z -1000
global x 0
global y 500
global z -3000
detached x 4000
detached y 1000
detached yaw 90000
distance 5000
look yaw -90000
look pitch -45000
point pitch 53130
point yaw -90000
```

File: `internal/wasbas/testdata/conformance/g3d_handles.bas`

```basic
' g3d_handles: entity and texture handle counters, FreeEntity and ClearWorld, and the errors 5, 7 and 9 of the 3D rows
Dim a As Integer = CreatePivot()
Dim b As Integer = CreateCube()
Dim c As Integer = CreateSphere(12)
Print "made " & a & " " & b & " " & c
FreeEntity b
Dim d As Integer = CreateCamera()
Print "after free " & d
EntityParent c, a
FreeEntity a
Try
    ShowEntity c
Catch e As RuntimeError
    Print "child freed " & e.Number
End Try
Dim w As Integer = FindChild(d, "lens")
Print "child " & w & " copy " & CopyEntity(w)
ClearWorld
Dim f As Integer = CreatePivot()
Print "after clear " & f
Try
    RenderWorld
Catch e As RuntimeError
    Print "no camera " & e.Number
End Try
Try
    EntityParent f, f
Catch e As RuntimeError
    Print "cycle " & e.Number
End Try
Try
    Print CreateSphere(2)
Catch e As RuntimeError
    Print "segments " & e.Number
End Try
Dim m As Integer = CreateMesh()
Print "vertices " & AddVertex(m, 0, 0, 0) & " " & AddVertex(m, 1, 0, 0) & " " & AddVertex(m, 0, 1, 0)
AddTriangle m, 0, 1, 2
Try
    AddTriangle m, 0, 1, 3
Catch e As RuntimeError
    Print "vertex index " & e.Number
End Try
Dim img As Integer = CreateImage(1, 1)
Dim t As Integer
Dim i As Integer
Try
    For i = 1 To 1025
        t = CreateTexture(img)
    Next
Catch e As RuntimeError
    Print "textures " & t & " " & e.Number
End Try
FreeTexture t
Print "next texture " & CreateTexture(img)
Try
    FreeTexture t
Catch e As RuntimeError
    Print "freed texture " & e.Number
End Try
ClearWorld
Print "cleared " & CreateTexture(img) & " " & CreatePivot()
```

File: `internal/wasbas/testdata/conformance/g3d_handles.out`

```text
made 1 2 3
after free 4
child freed 5
child 5 copy 6
after clear 7
no camera 5
cycle 5
segments 5
vertices 0 1 2
vertex index 9
textures 1024 7
next texture 1025
freed texture 5
cleared 1026 9
```

File: `internal/wasbas/testdata/conformance/g3d_classes.bas`

```basic
' g3d_classes: the prelude classes Entity, Mesh, Camera3D, Light, Material and Texture of g3d.bas on the 3D model
Sub P(t As String, v As Double)
    Print t & " " & CLng(v * 1000)
End Sub
Dim cam As New Camera3D(75)
cam.Range(0.1, 500)
cam.Zoom(50)
cam.Position(0, 2, 6)
Dim box As Mesh = Mesh.Cube()
box.Position(1, 0, 0)
box.Rotate(0, 90, 0)
box.Forward(2)
P "box x", box.X
P "box yaw", box.Yaw
Dim hub As New Entity(CreatePivot())
hub.Position(10, 0, 0)
box.Parent(hub, False)
P "world x", box.WorldX()
P "distance", box.DistanceTo(hub)
box.Parent(Nothing)
P "kept x", box.X
Dim sun As New Light("directional")
sun.Tint(&HFFEECC, 2)
sun.CastShadows()
sun.Face(0, -1, -1)
P "sun pitch", sun.Pitch
Dim mat As New Material()
mat.Color = &H3366FF
mat.Roughness = 0.25
mat.ApplyTo(box)
Dim tex As Texture = Texture.FromImage(CreateImage(2, 2))
tex.Repeat(4, 4)
mat.Map = tex
mat.ApplyTo(box)
Print "handles " & cam.Handle & " " & box.Handle & " " & hub.Handle & " " & sun.Handle & " " & tex.Handle
Dim tri As Mesh = Mesh.Build()
Print "vertices " & tri.Vertex(0, 0, 0) & " " & tri.Vertex(1, 0, 0) & " " & tri.Vertex(0, 1, 0)
tri.Triangle(0, 1, 2)
Dim twin As Mesh = box.Copy()
P "twin x", twin.X
P "twin yaw", twin.Yaw
Dim wheel As Entity = box.Child("wheel")
Print "child " & wheel.Handle
box.Body("dynamic", "box", 3)
box.Velocity(0, 4.5, 0)
box.Push(0, 1, 0)
P "vy", box.VY
If box.Sleeping Then Print "sleeping" Else Print "awake"
Try
    hub.Body("dynamic", "box")
Catch e As RuntimeError
    Print "pivot body " & e.Number
End Try
twin.Free()
Try
    twin.Show()
Catch e As RuntimeError
    Print "freed " & e.Number
End Try
tex.Free()
Try
    mat.ApplyTo(box)
Catch e As RuntimeError
    Print "freed texture " & e.Number
End Try
Print "pick " & cam.Pick(320, 180)
cam.Render()
cam.Listen()
```

File: `internal/wasbas/testdata/conformance/g3d_classes.out`

```text
box x -1000
box yaw 90000
world x 9000
distance 1000
kept x 9000
sun pitch -45000
handles 1 2 3 4 1
vertices 0 1 2
twin x 9000
twin yaw 90000
child 7
vy 4500
awake
pivot body 5
freed 5
freed texture 5
pick 0
```

File: `internal/wasbas/testdata/conformance/g3d_model.bas`

```basic
' g3d_model: the model results of P6 section 6.3: picks, projections, asset loads, FindChild, physics and positional sound
Sub P(t As String, v As Double)
    Print t & " " & CLng(v * 1000)
End Sub
Dim cam As Integer = CreateCamera(70)
Dim cube As Integer = CreateCube()
PositionEntity cube, 0, 0, -5
Print "pick " & CameraPick(cam, 320, 180) & " " & PickedEntity()
P "picked", PickedX() + PickedY() + PickedZ()
CameraProject cam, 1, 2, -3
P "projected", ProjectedX() + ProjectedY()
Dim kid As Integer = FindChild(cube, "Wheel")
Print "child " & kid & " " & FindChild(cube, "WHEEL") & " clips " & AnimationCount(cube)
Animate cube, 0
Dim spot As String = "assets/ship.glb"
Try
    Print LoadMesh(spot)
Catch e As RuntimeError
    Print "mesh " & e.Number
End Try
spot = "assets/ship.fbx"
Try
    Print LoadMesh(spot)
Catch e As RuntimeError
    Print "fbx " & e.Number
End Try
spot = "assets/wood.png"
Try
    Print LoadTexture(spot)
Catch e As RuntimeError
    Print "texture " & e.Number
End Try
PhysicsGravity 0, -1.62, 0
AddBody cube, "dynamic", "box", 2
SetVelocity cube, 1.5, -2, 0.25
ApplyImpulse cube, 0, 10, 0
PhysicsStep 0.5
P "vx", VelocityX(cube)
P "vy", VelocityY(cube)
P "vz", VelocityZ(cube)
If BodySleeping(cube) Then Print "sleeping" Else Print "awake"
Print "contacts " & CollisionCount()
Try
    Print CollisionA(0)
Catch e As RuntimeError
    Print "collision " & e.Number
End Try
Try
    AddBody kid, "static", "box"
Catch e As RuntimeError
    Print "child body " & e.Number
End Try
RemoveBody cube
Try
    P "removed", VelocityX(cube)
Catch e As RuntimeError
    Print "no body " & e.Number
End Try
Try
    EmitSound 1, cube
Catch e As RuntimeError
    Print "sound " & e.Number
End Try
SoundListener cube
SoundListener 0
Try
    SoundListener 99
Catch e As RuntimeError
    Print "listener " & e.Number
End Try
```

File: `internal/wasbas/testdata/conformance/g3d_model.out`

```text
pick 0 0
picked 0
projected 0
child 3 3 clips 0
mesh 53
fbx 52
texture 53
vx 1500
vy -2000
vz 250
awake
contacts 0
collision 9
child body 5
no body 5
sound 5
listener 5
```

- [ ] **Step 3: Run the corpus lint and see it fail**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/conformance -run '(?i)TestCorpusLint' -count=1
```

Expected: `--- FAIL: TestCorpusLint` with `conformance: invalid corpus:`, and for each of the four files `g3d_<name>.bas: name must start with one of fmt_, num_, …, opt_`.

- [ ] **Step 4: Add the prefix**

Edit: `internal/wasbas/conformance/conformance.go`

Old:
```go
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_", "cls_", "fn_", "gen_", "exc_", "qb_", "qbc_", "opt_"}
```
New:
```go
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_", "cls_", "fn_", "gen_", "exc_", "qb_", "qbc_", "opt_", "g3d_"}
```

- [ ] **Step 5: Run the cases in Go and in Node**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/conformance -run '(?i)TestConformance/cases/g3d_' -count=1 -v
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts|TestLoad)' -count=1
gofmt -l internal/wasbas/conformance
npm run test:wasbas
```

Expected:
- First command: four `--- PASS: TestConformance/cases/g3d_…` lines with no `internal:` detail.
- Second command: `ok`.
- gofmt prints nothing.
- `npm run test:wasbas` ends with `wasbas: <n> cases, <runs> runs, <demos> demos OK`, where `<n>` is 4 higher than before this task.
- On a Go and Node difference, follow the rule above the steps.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): add the g3d_ conformance cases for transforms, handles, classes and the model" -- internal/wasbas/conformance/conformance.go internal/wasbas/testdata/conformance/g3d_transforms.bas internal/wasbas/testdata/conformance/g3d_transforms.out internal/wasbas/testdata/conformance/g3d_handles.bas internal/wasbas/testdata/conformance/g3d_handles.out internal/wasbas/testdata/conformance/g3d_classes.bas internal/wasbas/testdata/conformance/g3d_classes.out internal/wasbas/testdata/conformance/g3d_model.bas internal/wasbas/testdata/conformance/g3d_model.out
```

Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report). The commit names 9 paths.

## Self-review

**Part 0 coverage for Part B**

| Part 0 | Covered by |
|---|---|
| §5.1 rows 93–175 | B1b (rows, `gfx3d.js`), B3 (builtins, one-sentence EN/DE docs), B5a (Go model) |
| §5.2–§5.3 rows 176–193 | B2 (rows, `physics.js`, `audio.js`), B3, B5b (`g3dphys.go`) |
| §5.4 | B6: all six classes with the listed members; `Material.Map` defaults to `Nothing` |
| §6.1–§6.2 | B5a: YXZ only, three's operation order kept, D2R and R2D computed at run time |
| §6.3 | B1b and B2 (JS), B5a and B5b (Go) |
| §6.4 | B5b: Phase 6 goes to `g3dCall` before `mediaCall`; recording through `Media.Record` |
| §6.5 | `clearWorld` sorts handles, children are slices, memo keys are strings; B7 prints only stored velocities, never simulation results |
| §9 | B4 |
| §13 | Every B row: B1 `TestP6Rows`, JS sync and cmdlog; B2; B3; B4; B5 `TestG3dTransformsMatchThree`; B6 `g3d_test.go`; B7 the four cases. One extra small test, `TestG3dCall` (B5b) |
| §14 | Every task ends with detect-changes and `commit-paths.sh` with explicit files |
| §15 | B5a, B5b and B6 in batch 4; B7 in batch 5 |

**Placeholder scan:** none. Every File block is complete. Every Edit `Old:` block was copied from the dry worktree after B5a.

**Names and signatures against §5–§9:**
- `G3dArgs`, `G3dResult`, `(*G3d).Call(idx int, a G3dArgs) G3dResult` and `(*Media).G3d()` match B.9.
- `g3dCall` is in `interp/g3d.go`.
- Row indexes use the `Idx…` constants of `registry.go`.
- The B6 class and member names, and the builtins they call, match §5.4 and `builtins/g3d.go` / `phys.go`.
- The prelude path is `@prelude/g3d.bas`; `Names` lists exactly the six classes.

**Generate and commit lines:**
- Only B5a has a Generate step (`g3d_transforms.json`), and B4 regenerates the IR goldens. B5b–B7 have none.
- Commits: B5b 6 paths, B6 4, B7 9. All are files, no directories.

**Deviations to record:**
- B5b also edits `host/g3d.go` and `host/media.go` (the body table) and adds `interp/g3d_test.go`.
- B6 edits `prelude_test.go`, because `TestModulesCompile` needs a program for every module.
- B7 edits `conformance.Prefixes`.
- The §16 claim "the repo corpus has no such identifiers" does not hold for four manual Markdown examples that use `Light`. B6 names them and runs `TestExamples`.
