# WasBas P6 — Part 0: overview and contract (3D, loaders, physics, positional audio)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 has no tasks of its own. It is the binding contract for Parts A–G of phase P6. Do not rename, retype or reinterpret anything defined here. A part may add names that stay internal to it. Where this file says "Part X's plan defines", that plan is the contract for the shape, and later parts follow it.

**Goal:** WasBas programs draw lit, textured 3D scenes. They load glTF, OBJ and STL models, simulate rigid bodies with Rapier and play sounds at 3D positions. P6 delivers:
- a pinned and checked vendor bundle of three.js and Rapier, loaded only by programs that use 3D or physics;
- the host modules `wb_g3d` and `wb_phys` and two positional `wb_snd` rows: 101 Blitz-style builtins and six prelude classes;
- an interpreter model of the scene graph that prints the same transform digits as the Node runtime with the real three;
- 3D rendering on the P5b WebGL2 device, with the 2D overlay on top;
- the exit rod test, three showcase demos and the handbook part "3D worlds".

**Base:** main at 6dbe369f5 (P5b executed, not pushed). Line numbers below are at that commit. Always confirm them against the real file.

**Architecture:**
- **One canvas, one context.** three's `WebGLRenderer` runs on the GL context of the P5b WebGL2 device. It renders into its own render targets. `RenderWorld` hands the finished picture to the device as one full-screen quad in the 2D draw stream.
- **Pay for what you use.** The runner reads the import section of the wasm module. Only a module that imports `wb_g3d` or `wb_phys` loads the 3D runtime files and the vendor bundles. Console and 2D programs load exactly what they load today.
- **Two engines, one model.** The JS runtime keeps every entity as a real three `Object3D`. The Go interpreter ports three's Object3D math in three's operation order. Picking, physics, mesh parsing, animation and particle simulation are not modelled. The interpreter and the Node "model mode" return fixed values for them (§6).
- **Real behaviour is tested where it runs.** Node tests the real three (scene only) and the real Rapier. One rod test covers the browser.
- **New code in new files.** Each runtime file stays under the 1,100-line budget. Existing files get hooks.

**Tech Stack:**
- Go 1.27.4, standard library only.
- Vanilla JS: classic scripts under `ui/js/wasbas/runtime/`, ES modules under `scripts/`.
- three 0.186.1, @dimforge/rapier3d-compat 0.21.0 and esbuild 0.28.2. All three are already in `package.json` (rapier `:104`, esbuild `:133`, three `:150`).
- Node ≥ 22; Chrome with WebGL2 (SwiftShader in tests); Git Bash.

**Spec:** `docs/superpowers/specs/2026-12-04-wasbas-design.md` §5.1, §6.1–§6.4, §7, §8.2, §11, §15, §16, §18, §19 P6.

**Earlier contracts:** the P1–P5 Part 0 files under `docs/superpowers/plans/`. This file adapts the process of `2026-12-10-wasbas-p5-0-overview.md` §11–§15 and builds on its device contract (§17.7). Everything frozen there still holds unless §1 changes it.

**Plan files** (under `docs/superpowers/plans/`, git-ignored, committed by the coordinator through `commit-paths.sh`): this file `2026-12-11-wasbas-p6-0-overview.md` and the seven part plans of §17.

**Research notes** (file:line facts at 6dbe369f5) are in `C:/disposable/wasbas/p6/`:
- `decisions.md` (D1–D13, binding);
- `recon/r1-runtime-1.md`, `recon/r2-compiler-1.md`, `recon/r3-vendor-1.md`. A correction in `decisions.md` applies to r3: the Rapier compat build embeds its wasm.

---

## 1. Decisions and spec amendments (P6-1 … P6-22)

This list wins over the spec for P6. Each entry gives the rule and who decided it, or the evidence. Where a coordinator decision looks wrong after reading the code, the decision stands, and a **Coordinator question** line gives the evidence.

**P6-1 Modules.**
- `wb_g3d` lives in `gfx3d.js`. It holds the scene, entities, cameras, lights, materials, textures, meshes, mesh loading, picking, fog, shadows, particles, sky, animation and `RenderWorld`.
- `wb_phys` is a new module in `physics.js`. A program without physics never loads Rapier (4.3 MB).
- Positional audio is two new `wb_snd` rows in `audio.js`. Each emitting voice gets a `PannerNode` (HRTF). three's `PositionalAudio` is not used.
- Every new registry row has `Phase: 6`.

*Decided by:* coordinator (D1).

**P6-2 Registry layout.**
- Rows 93–175 are `wb_g3d` (83 rows), rows 176–191 are `wb_phys` (16) and rows 192–193 are `wb_snd` (2). The registry then has 194 rows.
- Order, names and signatures are the tables of §5, exactly.
- New constants: `IdxG3dRenderWorld = 93`, `IdxG3dAnimationCount = 175`, `IdxPhysGravity = 176`, `IdxPhysCollisionSpeed = 191`, `IdxSndEmitSound = 192`, `IdxSndSoundListener = 193`.
- `codegen/debugmap.go:128` appends `"gfx3d"` (B1) and `"physics"` (B2) to the fixed module order, after `"storage"`.

*Decided by:* this Part 0 (D1).

**P6-3 Runtime files.** All are classic scripts in `ui/js/wasbas/runtime/`. Each is under 1,100 lines and listed in `BUDGET_FILES` (`scripts/test-wasbas.mjs:19-29`) by the task that creates it.

| File | Kind | Owner | Loaded |
|---|---|---|---|
| `gfx3d-scene.js` | helper (`R.createG3dScene`) | B1 | on demand, all modes |
| `gfx3d.js` | module `R.modules.gfx3d` (all `wb_g3d` defs) | B1 | on demand, all modes |
| `physics.js` | module `R.modules.physics` (all `wb_phys` defs) | B2 model, D1 Rapier | on demand, all modes |
| `gfx3d-render.js` | helper (`R.g3dRender`) | C2 | on demand, real mode only |
| `gfx3d-assets.js` | helper (`R.g3dAssets`) | C3 | on demand, real mode only |
| `gfx3d-fx.js` | helper (`R.g3dFx`) | C4 | on demand, real mode only |

- None of them is in `RUNTIME_FILES` (`scripts/wasbas/node-host.mjs:15`) or on the runner page. So the pins at `test-runtime-unit.mjs:805`, `:809` and `test-runner-unit.mjs:429` stay unchanged.
- An installer never touches `globalThis.WasBasThree` or `WasBasRapier` at install time. A host of a 2D run may install `gfx3d` after an earlier 3D run in the same page, and that must cost nothing.

*Decided by:* D2, refined here.

**P6-4 Vendor bundle.**
- `scripts/build-wasbas-vendor.mjs` writes `ui/js/vendor/wasbas/`:
  - `three-core.iife.js`: global `WasBasThree`, the `three` exports plus `Sky`, `OutputShader`, `UnrealBloomPass` and `FullScreenQuad`;
  - `three-loaders.iife.js`: global `WasBasThreeLoaders` with `GLTFLoader`, `MeshoptDecoder`, `OBJLoader`, `MTLLoader` and `STLLoader`. `three` resolves to `WasBasThree` through a sharedThree-style plugin (pattern: `scripts/build-browser-vendor.js:22-28`, with `globalThis.WasBasThree` in place of `window.THREE`);
  - `rapier.iife.js`: global `WasBasRapier` from `@dimforge/rapier3d-compat`, with the wasm embedded;
  - `manifest.json` (package versions; bytes and SHA-256 per file) and `LICENSES.md` (three MIT, Rapier Apache-2.0, meshoptimizer MIT).
- The script pins three 0.186.1, rapier3d-compat 0.21.0 and esbuild 0.28.2. It refuses other installed versions, as `scripts/build-aura-drift-vendor.mjs` does.
- `--check` rebuilds in memory and compares bytes. It exits 1 on any difference.
- The bundles use no `document.currentScript` banner, so Node can load them with `vm`.
- `package.json` gains `build:wasbas-vendor` and `check:wasbas-vendor`. `npm run test:wasbas` runs the check first.
- Vendor files are not in the line budget.
- MTLLoader ships but has no user until P7.

*Decided by:* D3. Spec §7 named one IIFE per addon group (three-gltf, three-obj, three-fbx); D3 replaces that.

**P6-5 On-demand loading.**
- `R.importModules(bytes)` (core.js) parses the wasm import section and returns the sorted distinct module names. It returns `null` for bytes it cannot parse. WasBas emits function imports only (`codegen/codegen.go:134`), so another import kind also gives `null`.
- `R.ON_DEMAND` (core.js) is the load table, in this load order:
  - `wb_g3d`: vendor `three-core.iife.js`; real-mode vendor `three-loaders.iife.js`; runtime `gfx3d-scene.js`, `gfx3d.js`; real-mode runtime `gfx3d-render.js`, `gfx3d-assets.js`, `gfx3d-fx.js`.
  - `wb_phys`: requires `wb_g3d`; real-mode vendor `rapier.iife.js`; runtime `physics.js`.
- `R.scriptsFor(modules, real)` returns `[{dir: 'vendor' | 'runtime', file}]`. Vendor files come first, then runtime files. The list has no duplicates and skips files already in `R.loadedScripts`.
- `R.initVendor()` awaits `WasBasRapier.init()` once, when `WasBasRapier` exists.
- The runner (A3) runs this in `start()` before `R.createHost`. It shows the state `loading` while scripts load. It loads script elements from `<data-wb-parent>/js/wasbas/runtime/` and `<data-wb-parent>/js/vendor/wasbas/`, which the CSP already allows (`internal/server/wasbas_runner.go:25-27`).
- The runner page and `TestWasBasRunnerPageIsFrozen` (`wasbas_runner_test.go:29-70`) do not change.
- The Node host (A4) does the same with `vm.runInThisContext`.

*Decided by:* D4. The import-section reading is this Part 0. Evidence: the `wb:run` message carries no module list (`runner.js:84-100`), and the IDE keeps the build's `modules` for its summary only (`wasbas-run.js:119-129`).

**P6-6 Device hooks.**
- The WebGL2 device gains `context()`, `beginExternal()`, `endExternal()` and `drawLayer(tex, w, h)` (§7.1). The Canvas2D device gains nothing.
- `RenderWorld` calls `renderer.resetState()` **before and after** every three render. Before is needed because the device changed GL state since three's last frame, so three's state cache is stale (`WebGLState.js:1207-1309`, `WebGLRenderer.js:3624-3633`). After is D5.
- Then `endExternal()` restores the device's own state.

*Decided by:* D5. The "before" call is a refinement found in the code.

**P6-7 Colour pipeline.**
- three renders into a linear render target. It does not tone map or sRGB-encode a target other than the screen (`WebGLRenderer.js:2378`, `:2387-2393`).
- So `RenderWorld` renders the scene into a multisampled HalfFloat target (UnsignedByte when `EXT_color_buffer_float` is missing). Optional bloom runs on that target. An `OutputShader` pass (ACES filmic, exposure, sRGB) writes an UnsignedByte target. The device draws that target's texture.

*Decided by:* this Part 0.

**P6-8 BASIC API.** It is the tables of §5: 101 builtins and the prelude classes `Entity`, `Mesh`, `Camera3D`, `Light`, `Material` and `Texture` in `internal/wasbas/prelude/g3d.bas`.

*Decided by:* D6.

**Decided (§18.1):** accepted. `CreateTexture img` covers loaded and `SetPixel` images; drawing 2D commands into an image moves to P7. *Original question:* WasBas has no `ImageBuffer` and no drawing into an image. The image builtins are `CreateImage`, `SetPixel` and `GetPixel` (`builtins/gfx.go:54-71`). P6 makes textures from image handles with `CreateTexture img`, which covers `LoadImage` and `SetPixel` images. Drawing 2D commands into an image would be a new 2D feature. This Part 0 proposes it for P7.

**P6-9 Conventions.**
- Angles are degrees. Distances are metres. Gravity defaults to (0, −9.81, 0).
- Colours are `RGB()` integers, read as sRGB.
- Handles are `Integer`. They start at 1 and count up per run. They are never reused. Entities and textures have separate counters. Handle 0 means "none": the current camera, the scene as parent, or no texture.
- Forward is −Z for every entity, as in three. `MoveEntity cam, 0, 0, -1` moves a camera forward.
- Euler order is **YXZ** (coordinator, §18.1): yaw about Y, then pitch about the new X, then roll about the new Z, as Blitz3D and three's `PointerLockControls`. Every `Object3D` that gets a handle gets `obj.rotation.reorder('YXZ')` at that moment (`Euler.js` `reorder` keeps the orientation), so a loaded child keeps its pose. The Go port uses the YXZ branches only.

**Decided (§18.1):** YXZ, as recommended. *Original question:* XYZ tilts the horizon when a camera yaws after it pitches. Blitz3D's pitch/yaw/roll and three's own first-person control use YXZ (`node_modules/three/examples/jsm/controls/PointerLockControls.js:7`). Switching is one constant in each engine (the `'YXZ'` branch of `Quaternion.js:325-330` and of `Euler.js:189`). This Part 0 recommends YXZ. The contract says XYZ until the coordinator decides.

**P6-10 Model semantics.**
- The interpreter and the Node model mode keep the entity transform state and validate every call. They log every `wb_g3d`, `wb_phys` and positional `wb_snd` call.
- Picking, physics, mesh parsing, animation and particle simulation are not modelled. §6 lists the fixed results.
- No error may depend on unmodelled state, except those §9 marks real-only.

*Decided by:* D7.

**P6-11 Rounded log arguments.**
- An f64 argument of a `wb_g3d.*`, `wb_phys.*` or `wb_snd.emit_sound` call is logged as `floor(v × 1e6 + 0.5) / 1e6`.
- Go: `math.Floor(float64(v*1e6)+0.5) / 1e6` in `host/cmdlog.go`. JS: `Math.floor(v * 1e6 + 0.5) / 1e6` in `core.js` `record()`.
- Non-finite values keep their text form. Other modules are unchanged, so no existing golden moves.

*Decided by:* this Part 0. Evidence: Go `math.Sin` and V8 `Math.sin` may differ in the last bit, and demo logs are compared exactly (`scripts/test-wasbas.mjs:166-176`, `:254`).

**P6-12 Runtime errors.**
- 52: an asset path that `ValidAssetPath` rejects, or a `LoadMesh` path whose extension is not `.glb`, `.gltf`, `.obj` or `.stl` (any case).
- 53: a missing asset. In the real runtime also an asset that does not decode.
- New **73 "Advanced feature unavailable"**: 3D on the Canvas2D device (detail `3D graphics need WebGL2`), a required glTF extension the runtime lacks (detail `glTF extension <name> is not supported`), and a `.gltf` with external file references (detail `external glTF files are not supported`). The detail travels in `WasBasRuntimeError.detail` (`core.js:57-65`), and `runner.js:126-134` appends it to the message.
- 73 is real-only. It joins `diag.RuntimeMessage`, `RUNTIME_MESSAGES` (`core.js:28-49`), `__RuntimeText` in `prelude/exceptions.bas`, `manualdata.RuntimeErrors` (`manualdata.go:17`) and `wasbas.rt.73` in the 16 `ui/lang/wasbas/*.json` files.

*Decided by:* D5, D8 and D9 (73 follows QBasic's "Advanced feature unavailable").

**P6-13 Compile-time codes.**
- **WB6006** (Error): `Mesh file '{path}' has an unsupported format; use .glb, .gltf, .obj or .stl`. It applies to a string literal passed to `LoadMesh`.
- **WB2501** (Error): `'{value}' is not a valid {what}; use {choices}`. It applies to a string literal passed as the body kind or shape of `AddBody`, the kind of `CreateLight` or the slot of `EntityTexture` (§9).
- Both get `wasbas.diag.*` keys in all 16 languages and handbook entries.

*Decided by:* D9.

**P6-14 Formats.**
- `LoadMesh` reads `.glb`, a self-contained `.gltf` (only `data:` URIs), `.obj` (MTL lines ignored) and `.stl` (binary or ASCII).
- Meshopt compression works. Draco, KTX2/basisu, MTL files and external `.gltf` buffers move to P7. Draco and KTX2 need decoder fetches and blob workers, and the runner's `connect-src` has no `'self'`.

*Decided by:* D3 and D8.

**P6-15 Demo assets.**
- A demo folder may hold `assets/` with `.glb` and `.wav` files: at most 512 KiB per file and 1 MiB per demo.
- `examples.go` embeds them. The example detail JSON carries them as base64. The IDE writes them to the copied project through the existing `/api/desktop/upload`.
- `TestDemos` and the Node demo stage pass them as assets.

*Decided by:* this Part 0, for D10.

**Decided (§18.1):** accepted as P6-15, with the security-agent review of F1. *Original question:* the gallery is text-only today. `examples.go:24` embeds only `*/*.bas` and `*/meta.json`. `Detail.Files` holds text (`examples.go:46-49`). `copyExample` writes text through a JSON PUT (`wasbas-project.js:257-281`). `TestDemos` runs without assets (`examples_test.go:146`). `demoFiles` allows no folder (`examples_test.go:72`). D10 needs a GLB and positional WAV sounds, so P6-15 adds binary assets, and the security-agent reviews F1. The alternative is a text `.gltf` with data URIs and no sounds in the demos, which drops D10's sound requirement.

**P6-16 Generated assets.**
- `scripts/wasbas/make-g3d-assets.mjs` writes every binary asset of P6 with our own code. It has a GLB writer, a PNG encoder (`node:zlib`), glTF animation channels and a WAV synthesizer. It uses no GLTFExporter, no download and no `ui/3d/*.glb`.
- C3 creates it with the fixture mode. The fixtures are `internal/wasbas/testdata/g3d/lit-cube.glb` and `internal/wasbas/testdata/g3d/draco-required.glb`. F2 adds the demo mode.
- Its outputs are MIT, like the repo.

*Decided by:* D10 and D11.

**P6-17 Exit wording.** "A physics drop test settles deterministically in the interpreter command log" becomes "…settles deterministically in the headless (Node) runtime command log, identically on two runs".

*Decided by:* D7.

**P6-18 Spec amendments.** G4 writes them into the spec:
- §6.1: add a module row `wb_phys | physics | Rapier rigid bodies; loaded only when imported`. The `wb_snd` row gains "positional voices (P6)". The line "the runner lazy-loads only those" becomes "the runner reads the module's import section and loads only the needed runtime files and vendor bundles".
- §6.3: the model note of P6-10 and the API of §5.
- §6.4: `package.json:98` becomes `:104`. Rapier runs in `wb_phys`.
- §7: the vendor layout of P6-4. `package.json:127` becomes `:133` (esbuild) and `:144` becomes `:150` (three). Draco, KTX2, MTL and external `.gltf` go to P7.
- About line 530: "`permissions.network` … must be empty (WB6005)" becomes "(WB6007, reserved)". WB6005 stays "module not found" (`diag/catalog.go:147`).
- §11: 3D calls are logged, transforms are modelled, picking and physics are not.
- §16: the rod test path `ui/desktop_wasbas_browser_test.go` (which does not exist) becomes `internal/server/wasbas_g3d_browser_test.go`.
- §18: `wasbas.rt.73`.
- §19 P6: the exit wording of P6-17; "2 examples" becomes "3 showcase demos (floor 2)".

*Decided by:* D9.

**P6-19 Handbook.**
- A new part "3D worlds" (id `3d`, numeral `V`) comes after "Advanced" with chapters 41–44. "Reference A–Z" becomes numeral `VI`. A new `ref/h.md` covers `HideEntity`.
- Every new builtin, prelude class and member, WB code and `rt73` gets an entry.
- 3D handbook examples use the modes `run` (printing modelled values) and `no-run`. They have no screenshots, because the interpreter draws no 3D.

*Decided by:* D9 and D12 (coverage stays "complete").

**P6-20 Lean tests.** §13 lists every test. Nothing else is added.

*Decided by:* D12 and the user ("nur was notwendig ist um fehlerfreie funktion sicherzustellen").

**P6-21 Execution gate.** The coordinator asks the user before batch 1 runs on main.

*Decided by:* the user.

**P6-22 Parts.** The parts are A–G as in §3. Task ids are `<letter><n>`.

*Decided by:* D13, refined here.

---

## 2. Scope and exit criteria

**In scope:**
- the vendor bundle and on-demand loading;
- the API of §5 in the compiler, the interpreter, the JS runtime and the prelude;
- WebGL2 rendering with sky, environment, fog, shadows, bloom and particles;
- glTF, OBJ and STL loading;
- Rapier rigid bodies with collision events;
- HRTF positional voices;
- binary demo assets, three demos and the handbook.

**Out of scope (P7 or later):**
- Draco, KTX2, MTL, external `.gltf` and FBX;
- joints, raycasts against physics, and instancing;
- render-to-image and skeletal retargeting;
- 3D in QB-dialect files, which use whatever the existing nil-`QB` rule of `builtins.go:68` gives, with no QB overloads.

**Exit criteria** (all must hold):
1. `node scripts/build-wasbas-vendor.mjs --check` exits 0. `npm run test:wasbas` runs it.
2. `TestWasBasG3dBrowser` (§11) passes:
   - the runner draws on `webgl2`;
   - the lit, textured fixture GLB is nonblank and shows its texture colours;
   - a click and a program-side `CameraPick` both return the mesh handle.
3. The physics drop stage of `npm run test:wasbas` (D1) passes. The program settles, and two runs give identical stdout and identical command logs.
4. A console or 2D module loads no new script (A3 unit check).
5. `go test ./internal/wasbas/... -count=1` and `npm run test:wasbas` are green. The handbook says `"coverage": "complete"`, and `TestCoverage` and `TestFresh` pass.
6. Three demos are in the gallery. They pass `TestDemos`, meet the §10 quality bar in the coordinator review, and the user signs them off.

---

## 3. Parts, file ownership and dependencies

| Part | Name | Tasks | Creates / modifies (main files) |
|---|---|---|---|
| A | Vendor and on-demand loading | A1–A4 | `scripts/build-wasbas-vendor.mjs`, `ui/js/vendor/wasbas/*` (generated), `package.json`, `core.js`, `audio.js` (Node sound performer), `runner.js`, `scripts/wasbas/node-host.mjs`, `scripts/test-wasbas.mjs`, new `scripts/wasbas/test-g3d-unit.mjs` |
| B | API surface, models and diagnostics | B1–B7 | `host/registry.go`, `host/host_test.go`, `host/js_sync_test.go`, `host/cmdlog.go`, `codegen/debugmap.go`, `core.js`, new `gfx3d-scene.js`, `gfx3d.js`, `physics.js`, `audio.js` (defs), new `builtins/g3d.go`, `builtins/phys.go`, `builtins/builtins.go`, `builtins/builtins_test.go`, `diag/*`, new `sema/g3dcheck.go`, `prelude/exceptions.bas`, `manualdata.go`, `ui/lang/wasbas/*.json`, new `host/g3dmath.go`, `host/g3d.go`, `host/g3dphys.go`, new `interp/g3d.go`, `interp/hostcall.go`, new `prelude/g3d.bas`, `prelude/prelude.go`, `conformance/conformance.go`, new `testdata/conformance/g3d_*` |
| C | Real 3D runtime | C1–C4 | `gfx-webgl.js`, `test-runtime-unit.mjs`, new `gfx3d-render.js`, `gfx3d-assets.js`, `gfx3d-fx.js`, `runner.js` (run-end dispose), new `scripts/wasbas/make-g3d-assets.mjs`, new `internal/wasbas/testdata/g3d/*.glb` |
| D | Physics and positional audio | D1–D2 | `physics.js` (Rapier), `audio.js` (panner voices), `scripts/test-wasbas.mjs` (drop stage), new `scripts/wasbas/testdata/g3d-drop.bas` |
| E | Exit test | E1 | new `internal/server/wasbas_g3d_browser_test.go` |
| F | Demos | F1–F5 | `examples/examples.go`, `examples/examples_test.go`, `server/wasbas_handlers.go`, `server/wasbas_handlers_test.go`, `ui/js/desktop/apps/wasbas/wasbas-project.js`, `make-g3d-assets.mjs`, new `examples/{cascade,orrery,neoncity}/**` |
| G | Handbook, docs, spec record | G1–G4 | `documentation/wasbas-manual/**`, `ui/wasbas-manual/**` (built), `documentation/wasbas.md`, the spec |

**Shared files** are edited in this order (each arrow is a batch order or an order inside a batch):
- `ui/js/wasbas/runtime/core.js`: A2 → B1 (`roundLog`) → B4 (message 73).
- `ui/js/wasbas/runtime/runner.js`: A3 → C2.
- `ui/js/wasbas/runtime/audio.js`: A2 → B2 → D2.
- `ui/js/wasbas/runtime/physics.js`: B2 → D1.
- `scripts/test-wasbas.mjs`: A1 → A4 → B1 → B2 → C2 → C3 → C4 → D1 → F1.
- `scripts/wasbas/test-g3d-unit.mjs`: A2 → A3 → A4 → C3 → C4 → D2.
- `host/registry.go`, `host/host_test.go`, `host/js_sync_test.go`, `codegen/debugmap.go`: B1 → B2.
- `documentation/wasbas-manual/manual.json` and `ui/wasbas-manual/**`: B3 → B4 → G1 → G2 → G3 → G4.
- `scripts/wasbas/make-g3d-assets.mjs`: C3 → F2.
- `internal/wasbas/examples/examples_test.go`: F1 → F3 → F4 → F5.

**Dependencies:**
- B1's Node runs need A (vendor and loading). B's Go tasks do not.
- C and D need A and B.
- E needs C and D2 is not needed.
- F needs B, C and D.
- G needs B (API frozen). It can run beside F.

---

## 4. Vendor and loading contract (Part A)

**4.1 Build script** (`scripts/build-wasbas-vendor.mjs`, A1):
- It is an ES module. It uses `esbuild.build` with `bundle: true`, `format: 'iife'`, `globalName`, `minify: true`, `legalComments: 'inline'`, `target: 'es2022'` and `write: false`. It runs from `stdin` entry text.
- It reads each package's `package.json` version and stops with a clear message on a version other than the pin.
- Entries:
  - core: `export * from 'three'; export { Sky } from 'three/addons/objects/Sky.js'; export { OutputShader } from 'three/addons/shaders/OutputShader.js'; export { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'; export { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';`
  - loaders: GLTFLoader, OBJLoader, MTLLoader, STLLoader and `MeshoptDecoder` (`three/addons/libs/meshopt_decoder.module.js`), with `three` mapped to `globalThis.WasBasThree`;
  - rapier: `export * from '@dimforge/rapier3d-compat';`. If esbuild sees `import.meta.url`, define it to `""`; the embedded wasm makes it dead code.
- `manifest.json`: `{ "three": "0.186.1", "rapier": "0.21.0", "esbuild": "0.28.2", "files": { "<name>": { "bytes": n, "sha256": "…" } } }`, two-space JSON with a trailing LF.
- `--check` builds into memory and compares all five outputs byte for byte. It prints one line and exits 0 or 1.
- A1's Generate step builds the files once. Its commit line names the five files.

**4.2 Core additions** (A2, `core.js`):
- `host.imports` (`core.js:399`) gains `wb_g3d: {}` and `wb_phys: {}`.
- `R.importModules(bytes)`, `R.ON_DEMAND`, `R.scriptsFor(modules, real)`, `R.loadedScripts` (a `Set` of `dir/file`) and `R.initVendor()`, all as in P6-5.
- New `createHost` options:
  - `assets`: a function `path → Uint8Array | null`, stored as `host.assetBytes`, or null;
  - `g3dModel`: a boolean, stored as `host.g3dModel` (default false).
- `wb.res_i32` (`core.js:539-550`) passes `error.detail` to `WasBasRuntimeError`.
- In `audio.js`, `host.assetPerformers.sound` gives a silent handle (`s.addSound(null)`) when `host.assetBytes` returns bytes for the path. Otherwise it calls `R.assetMissing` as today. This matches Go's `LoadSound` with an asset loader (`host/media.go:431-441`).

**4.3 Runner** (A3, `runner.js`):
- `start(msg)` (`:501-557`):
  1. It drops the old run and builds `r` with `host: null`, then sets `run = r` and posts `wb:started`.
  2. It computes `need = R.scriptsFor(R.importModules(msg.wasm) || [], true)`.
  3. If `need` is not empty, it sets the state `loading`, awaits `env.loadScripts(need)` and then `R.initVendor()`. It returns if `run !== r || r.ended`.
  4. On a load failure it finishes with `{status: 'trap', detail: 'load: <file>'}`.
  5. Then it continues as today: `R.createHost(…)` and `instantiate`.
- `drop` (`:328-333`) and `finish` (`:310-325`) accept `r.host === null`.
- `boot` gives `env.loadScripts(list)`. It appends one `<script>` at a time to `document.head` with `src = parentOrigin + (dir === 'vendor' ? '/js/vendor/wasbas/' : '/js/wasbas/runtime/') + file`. It resolves on `load`, rejects on `error`, and adds the file to `R.loadedScripts`.
- `decodeAsset` and `assetReply` (`:459-499`) first look for `host.assetKinds[request.type]`, an object `{decode(bytes, env) → Promise, add(decoded, stmt) → handle}`. Without it they keep today's image and sound branches.
- A rejection that is a `WasBasRuntimeError` keeps its number and detail. Any other rejection is 53.

**4.4 Node host** (A4, `node-host.mjs`):
- `runModule` (`:87-165`) compiles first. It reads `WebAssembly.Module.imports(module)` and loads `R.scriptsFor(names, real)` with `vm.runInThisContext`, where `real = opts.g3dModel === false`. Then it runs `R.initVendor()` and only then `R.createHost`.
- Before any loader script, it sets `globalThis.self ??= globalThis`, because GLTFLoader reads `self.URL` (`GLTFLoader.js:3355`).
- New options:
  - `assets`: an object of path → `Uint8Array`, passed as the function `host.assetBytes`;
  - `g3dModel`: default true.
- The loop awaits a thenable that `host.perform()` returns.
- `loadVendorNode(files)` is exported for the unit tests.
- `scripts/test-wasbas.mjs` adds `scripts/wasbas/test-g3d-unit.mjs` to `BUDGET_FILES`, and `main` spawns it.

---

## 5. BASIC API contract (B3 builtins, B1/B2 rows, B6 prelude)

**Rules for all rows:**
- A row with a statement id (signature ending in `t`) raises its errors by throwing `WasBasRuntimeError(n, stmt)`. It is not an `ErrCode` row.
- A row without `t` cannot fail.
- Every `t` row of `wb_g3d` checks the device first. If `options.gfxDevice` exists and has no `context` function, it raises 73.
- `Boolean` results are −1 or 0.
- Builtin categories: rows 93–175 `"3d"`, rows 176–191 `"physics"`, rows 192–193 `"sound"`.
- `DocEN` and `DocDE` are one sentence each.

**Common errors:**
- **5h**: the handle is not a live entity, or not of the kind the call needs;
- **7**: a cap is reached: 50,000 live entities, 1,024 live textures, 200,000 points per cloud, 1,000,000 vertices or 2,000,000 triangles per built mesh;
- **9**: an index out of range.

**"Model" column:** the result in the interpreter and in the Node model mode when it differs from the real runtime. Empty means modelled exactly.

**5.1 `wb_g3d` (gfx3d.js)**

| # | Builtin | Import `'sig'` → result | Errors | Model |
|---|---|---|---|---|
| 93 | `RenderWorld [camera = 0]` | `render_world 'it'` | 5h, 5 when there is no live camera; 73 | nothing drawn |
| 94 | `WorldClearColor color` | `clear_color 'i'` | — | |
| 95 | `WorldFog color, near#, far#` (far 0 = off) | `fog 'iddt'` | 5 near < 0 or 0 < far ≤ near | |
| 96 | `WorldFogDensity color, density#` (0 = off) | `fog_density 'idt'` | 5 density < 0 | |
| 97 | `WorldSky top, horizon, ground` | `sky 'iii'` | — | |
| 98 | `WorldSun elevation#, azimuth# [, turbidity# = 2]` | `sun 'dddt'` | 5 turbidity outside 1–20 | |
| 99 | `WorldEnvironment intensity#` | `environment 'dt'` | 5 < 0 | |
| 100 | `WorldShadows on` | `shadows 'i'` | — | |
| 101 | `WorldExposure exposure#` | `exposure 'dt'` | 5 ≤ 0 | |
| 102 | `WorldBloom strength#, radius#, threshold#` (strength 0 = off) | `bloom 'dddt'` | 5 negative or radius > 1 | |
| 103 | `ClearWorld` | `clear_world ''` | — | |
| 104 | `CreateCamera([fov# = 60]) As Integer` | `create_camera 'dt'` → i32 | 5 fov outside 1–179; 7 | |
| 105 | `CameraFOV camera, fov#` | `camera_fov 'idt'` | 5h; 5 range | |
| 106 | `CameraRange camera, near#, far#` | `camera_range 'iddt'` | 5h; 5 near ≤ 0 or far ≤ near | |
| 107 | `CameraOrtho camera, height#` (0 = perspective) | `camera_ortho 'idt'` | 5h; 5 < 0 | |
| 108 | `CameraPick(camera, x#, y#) As Integer` | `camera_pick 'iddt'` → i32 | 5h | 0; picked values all 0 |
| 109 | `PickedEntity() As Integer` | `picked_entity ''` → i32 | — | 0 |
| 110 | `PickedX() As Double` | `picked_x ''` → f64 | — | 0 |
| 111 | `PickedY() As Double` | `picked_y ''` → f64 | — | 0 |
| 112 | `PickedZ() As Double` | `picked_z ''` → f64 | — | 0 |
| 113 | `CameraProject camera, x#, y#, z#` | `camera_project 'idddt'` | 5h | projected values 0 |
| 114 | `ProjectedX() As Double` | `projected_x ''` → f64 | — | 0 |
| 115 | `ProjectedY() As Double` | `projected_y ''` → f64 | — | 0 |
| 116 | `CreatePivot() As Integer` | `create_pivot 't'` → i32 | 7 | |
| 117 | `CreateCube() As Integer` (1 × 1 × 1) | `create_cube 't'` → i32 | 7 | |
| 118 | `CreateSphere([segments = 24]) As Integer` (diameter 1) | `create_sphere 'it'` → i32 | 5 segments outside 3–128; 7 | |
| 119 | `CreateCylinder([segments = 24]) As Integer` | `create_cylinder 'it'` → i32 | as 118 | |
| 120 | `CreateCone([segments = 24]) As Integer` | `create_cone 'it'` → i32 | as 118 | |
| 121 | `CreatePlane([divisions = 1]) As Integer` (1 × 1 in XZ, facing +Y) | `create_plane 'it'` → i32 | 5 outside 1–256; 7 | |
| 122 | `CreateTorus([thickness# = 0.25] [, segments = 32]) As Integer` | `create_torus 'dit'` → i32 | 5 thickness outside (0, 1) or segments outside 3–128; 7 | |
| 123 | `CreateMesh() As Integer` (empty, built by the next three rows) | `create_mesh 't'` → i32 | 7 | |
| 124 | `AddVertex(mesh, x#, y#, z# [, u# = 0] [, v# = 0]) As Integer` | `add_vertex 'idddddt'` → i32 | 5h (not a built mesh); 7 | returns the vertex index (modelled) |
| 125 | `AddTriangle mesh, a, b, c` | `add_triangle 'iiiit'` | 5h; 9 vertex index; 7 | |
| 126 | `VertexColor mesh, index, color` | `vertex_color 'iiit'` | 5h; 9 | |
| 127 | `LoadMesh(path$) As Integer` | `load_mesh 'st'` → i32, Suspends, Fetch `res_i32` | 52, 53; real-only 53 decode, 73; 7 | an empty `model` entity after the existence check |
| 128 | `FindChild(entity, name$) As Integer` | `find_child 'ist'` → i32 | 5h | a placeholder child per (entity, lower-case name), never 0 |
| 129 | `CopyEntity(entity) As Integer` | `copy_entity 'it'` → i32 | 5h; 7 | |
| 130 | `FreeEntity entity` | `free_entity 'it'` | 5h | |
| 131 | `PositionEntity entity, x#, y#, z# [, global = False]` | `position_entity 'idddit'` | 5h | |
| 132 | `MoveEntity entity, x#, y#, z#` (local axes) | `move_entity 'idddt'` | 5h | |
| 133 | `TranslateEntity entity, x#, y#, z#` (parent axes) | `translate_entity 'idddt'` | 5h | |
| 134 | `RotateEntity entity, pitch#, yaw#, roll#` | `rotate_entity 'idddt'` | 5h | |
| 135 | `TurnEntity entity, pitch#, yaw#, roll#` | `turn_entity 'idddt'` | 5h | |
| 136 | `ScaleEntity entity, x#, y#, z#` | `scale_entity 'idddt'` | 5h | |
| 137 | `PointEntity entity, target` | `point_entity 'iit'` | 5h | |
| 138 | `LookAt entity, x#, y#, z#` | `look_at 'idddt'` | 5h | |
| 139 | `EntityParent entity, parent [, keepWorld = True]` (parent 0 = scene) | `entity_parent 'iiit'` | 5h; 5 cycle | |
| 140 | `ShowEntity entity` | `show_entity 'it'` | 5h | |
| 141 | `HideEntity entity` | `hide_entity 'it'` | 5h | |
| 142 | `EntityX(entity [, global = False]) As Double` | `entity_x 'iit'` → f64 | 5h | |
| 143 | `EntityY(entity [, global = False]) As Double` | `entity_y 'iit'` → f64 | 5h | |
| 144 | `EntityZ(entity [, global = False]) As Double` | `entity_z 'iit'` → f64 | 5h | |
| 145 | `EntityPitch(entity) As Double` | `entity_pitch 'it'` → f64 | 5h | |
| 146 | `EntityYaw(entity) As Double` | `entity_yaw 'it'` → f64 | 5h | |
| 147 | `EntityRoll(entity) As Double` | `entity_roll 'it'` → f64 | 5h | |
| 148 | `EntityDistance(a, b) As Double` (world) | `entity_distance 'iit'` → f64 | 5h | |
| 149 | `EntityPickable entity, on` | `entity_pickable 'iit'` | 5h | |
| 150 | `EntityColor entity, color` | `entity_color 'iit'` | 5h | |
| 151 | `EntityPBR entity, metalness#, roughness#` | `entity_pbr 'iddt'` | 5h; 5 outside 0–1 | |
| 152 | `EntityEmissive entity, color [, intensity# = 1]` | `entity_emissive 'iidt'` | 5h; 5 < 0 | |
| 153 | `EntityAlpha entity, alpha#` | `entity_alpha 'idt'` | 5h; 5 outside 0–1 | |
| 154 | `EntityWireframe entity, on` | `entity_wireframe 'iit'` | 5h | |
| 155 | `EntityFlat entity, on` (faceted shading) | `entity_flat 'iit'` | 5h | |
| 156 | `EntityShadow entity, cast [, receive = True]` | `entity_shadow 'iiit'` | 5h | |
| 157 | `EntityTexture entity, texture [, slot$ = "color"]` (texture 0 removes) | `entity_texture 'iist'` | 5h; 5 unknown texture or slot | |
| 158 | `LoadTexture(path$) As Integer` | `load_texture 'st'` → i32, Suspends, Fetch `res_i32` | 52, 53; real-only 53 decode; 7 | a texture handle after the existence check |
| 159 | `CreateTexture(image) As Integer` (copies the pixels) | `create_texture 'it'` → i32 | 5 unknown image; 7 | |
| 160 | `TextureRepeat texture, u#, v#` | `texture_repeat 'iddt'` | 5 unknown texture; 5 ≤ 0 | |
| 161 | `FreeTexture texture` | `free_texture 'it'` | 5 unknown texture | |
| 162 | `CreateLight(kind$ [, color = &HFFFFFF] [, intensity# = -1]) As Integer` | `create_light 'sidt'` → i32 | 5 kind; 5 intensity < 0 other than −1; 7 | |
| 163 | `LightColor light, color, intensity# [, ground = 0]` | `light_color 'iidit'` | 5h; 5 < 0 | |
| 164 | `LightRange light, distance#` (point, spot) | `light_range 'idt'` | 5h; 5 kind; 5 < 0 | |
| 165 | `LightCone light, angle# [, penumbra# = 0.2]` (spot) | `light_cone 'iddt'` | 5h; 5 kind; 5 angle outside (0, 90] or penumbra outside 0–1 | |
| 166 | `LightShadow light, on [, size = 1024] [, range# = 20]` | `light_shadow 'iiidt'` | 5h; 5 ambient or hemisphere; 5 size not a power of two in 256–4096 | |
| 167 | `CreateEmitter(max [, texture = 0]) As Integer` | `create_emitter 'iit'` → i32 | 5 max outside 1–20,000; 5 texture; 7 | a placeholder entity, no particles |
| 168 | `EmitterRate emitter, perSecond#, life#` | `emitter_rate 'iddt'` | 5h; 5 rate < 0 or life ≤ 0 | |
| 169 | `EmitterMotion emitter, speed#, spread#, gx#, gy#, gz#` | `emitter_motion 'idddddt'` | 5h; 5 spread outside 0–180 | |
| 170 | `EmitterLook emitter, startColor, endColor, startSize#, endSize#` | `emitter_look 'iiiddt'` | 5h; 5 size < 0 | |
| 171 | `EmitBurst emitter, count` | `emit_burst 'iit'` | 5h; 5 count < 0 | no particles |
| 172 | `CreatePoints([size# = 1]) As Integer` | `create_points 'dt'` → i32 | 5 ≤ 0; 7 | |
| 173 | `AddPoint points, x#, y#, z#, color` | `add_point 'idddit'` | 5h; 7 | point count modelled |
| 174 | `Animate entity, clip [, speed# = 1]` (clip −1 stops) | `animate 'iidt'` | 5h; 5 clip < −1 | no-op |
| 175 | `AnimationCount(entity) As Integer` | `animation_count 'it'` → i32 | 5h | 0 |

**Further rules for 5.1:**
- `CreateLight` kinds are `ambient`, `hemisphere`, `directional`, `point` and `spot`, in any case. Intensity −1 picks the kind's default: 0.4, 1, 2.5, 30 and 60. Point and spot intensities are in three's physical units (candela).
- `EntityTexture` slots are `color`, `emissive`, `normal`, `roughness` and `bump`.
- Material setters work on the entity and every mesh below it. A shared material is copied on its first write, so a copy never repaints its source.
- New meshes cast and receive shadows.
- `CopyEntity` makes a top-level entity with the source's local position, rotation and scale. Its children are copied but get no handles.
- `FreeEntity` frees the entity's subtree, the handles below it, their bodies and their looping voices.
- `ClearWorld` frees all entities and textures. The handle counters continue.
- The camera of `RenderWorld 0` is the most recently created live camera.
- `RenderWorld` sets `host.gfx.open = true`, so the runner shows the canvas.
- Directional and spot lights shine along their local −Z. Their three `target` is an unregistered child at (0, 0, −1).
- A `LoadTexture` or `CreateTexture` texture uses the sRGB colour space with mipmaps. Image row 0 is the texture's top (v = 1). A transparent pixel gives alpha 0, and such a texture sets `alphaTest 0.5` on the materials that use it.

**5.2 `wb_phys` (physics.js)**

| # | Builtin | Import `'sig'` → result | Errors | Model |
|---|---|---|---|---|
| 176 | `PhysicsGravity x#, y#, z#` | `gravity 'ddd'` | — | |
| 177 | `AddBody entity, kind$, shape$ [, mass# = 1]` | `add_body 'issdt'` | 5h; 5 kind or shape; 5 the entity already has a body or has a parent; 5 a dynamic `mesh` shape; 5 mass ≤ 0; 5 shape on a pivot, camera, light, emitter or points entity; real-only 5 for empty geometry | records the body |
| 178 | `RemoveBody entity` | `remove_body 'it'` | 5h; 5 no body | |
| 179 | `BodyMaterial entity, friction#, bounce#` | `body_material 'iddt'` | 5h; 5 no body; 5 < 0 | |
| 180 | `BodyDamping entity, linear#, angular#` | `body_damping 'iddt'` | as 179 | |
| 181 | `ApplyImpulse entity, x#, y#, z#` (world, at the centre) | `apply_impulse 'idddt'` | as 178 | no effect |
| 182 | `SetVelocity entity, x#, y#, z#` | `set_velocity 'idddt'` | as 178 | stores the velocity |
| 183 | `VelocityX(entity) As Double` | `velocity_x 'it'` → f64 | as 178 | the stored value (0 at first) |
| 184 | `VelocityY(entity) As Double` | `velocity_y 'it'` → f64 | as 178 | as 183 |
| 185 | `VelocityZ(entity) As Double` | `velocity_z 'it'` → f64 | as 178 | as 183 |
| 186 | `BodySleeping(entity) As Boolean` | `body_sleeping 'it'` → i32 | as 178 | False |
| 187 | `PhysicsStep [dt# = -1]` (−1 = `DeltaTime`) | `step 'd'` | — | no-op |
| 188 | `CollisionCount() As Integer` | `collision_count ''` → i32 | — | 0 |
| 189 | `CollisionA(index) As Integer` | `collision_a 'it'` → i32 | 9 | always 9 |
| 190 | `CollisionB(index) As Integer` | `collision_b 'it'` → i32 | 9 | always 9 |
| 191 | `CollisionSpeed(index) As Double` | `collision_speed 'it'` → f64 | 9 | always 9 |

Body kinds are `dynamic`, `static` and `kinematic`. Shapes are `box`, `sphere`, `capsule`, `cylinder`, `cone`, `hull` and `mesh`. Both are case-insensitive. Programs loop `For i = 0 To CollisionCount() - 1`, so the model's error 9 never fires in a correct program.

**5.3 `wb_snd` positional rows (audio.js)**

| # | Builtin | Import `'sig'` → result | Errors | Model |
|---|---|---|---|---|
| 192 | `EmitSound sound, entity [, volume# = 1] [, pitch# = 1] [, looped = False]` | `emit_sound 'iiddit'` | 5 unknown sound; 5h | logged |
| 193 | `SoundListener entity` | `sound_listener 'it'` | 5h | logged |

- `StopSound sound` and `FreeSound sound` also stop that sound's positional voices. Volume and pitch clamp as in `PlaySound` (`audio.js:87-93`).
- The default listener is the camera of the last `RenderWorld`.

**5.4 Prelude `g3d.bas` (B6)**

- The classes call the builtins directly, as `qbsound.bas` calls `Sound` and the suspending `Sleep`.
- An error inside a member reports the prelude line `@prelude/g3d.bas:<n>`, as for every prelude (`lower/intrinsics_test.go:82`).
- No member is `Overridable`, so dead-code elimination drops unused members.
- `Entity` holds `Protected h As Integer`.
- A user declaration named like a class still wins (lookup order of `sema/prelude.go`).

| Class | Members (→ builtin) |
|---|---|
| `Entity` | `New(handle)`; `Handle` (ReadOnly); `Position(x, y, z, Optional global = False)` → PositionEntity; `Move(x, y, z)` → MoveEntity; `Forward(distance)` → MoveEntity h, 0, 0, −distance; `Rotate(p, y, r)` → RotateEntity; `Turn(p, y, r)` → TurnEntity; `Scale(x, y, z)` → ScaleEntity; `PointAt(target As Entity)` → PointEntity; `Face(x, y, z)` → LookAt; `Parent(p As Entity, Optional keepWorld = True)` → EntityParent (Nothing → 0); `Show()`, `Hide()`, `Free()`; `X`, `Y`, `Z`, `Pitch`, `Yaw`, `Roll` (ReadOnly, local); `WorldX()`, `WorldY()`, `WorldZ()`; `DistanceTo(other As Entity)`; `Child(name) As Entity` → FindChild (Nothing for 0); `SetColor(c)`; `SetPBR(m, r)`; `SetEmissive(c, Optional i = 1)`; `SetAlpha(a)`; `SetTexture(t As Texture, Optional slot = "color")`; `SetShadows(cast, Optional receive = True)`; `Body(kind, shape, Optional mass = 1)` → AddBody; `Push(x, y, z)` → ApplyImpulse; `Velocity(x, y, z)` → SetVelocity; `VX`, `VY`, `VZ`, `Sleeping` (ReadOnly); `Emit(sound, Optional volume = 1, Optional pitch = 1, Optional looped = False)` → EmitSound |
| `Mesh` (Inherits Entity) | `New(handle)`; Shared `Cube()`, `Sphere(Optional segments = 24)`, `Cylinder(…)`, `Cone(…)`, `Plane(Optional divisions = 1)`, `Torus(Optional thickness = 0.25, Optional segments = 32)`, `Load(path) As Mesh`, `Build() As Mesh` → CreateMesh; `Vertex(x, y, z, Optional u = 0, Optional v = 0) As Integer`; `Triangle(a, b, c)`; `Copy() As Mesh`; `Play(clip, Optional speed = 1)` → Animate |
| `Camera3D` (Inherits Entity) | `New(Optional fov = 60)`; `Zoom(fov)`; `Range(near, far)`; `Ortho(height)`; `Pick(x, y) As Integer`; `Render()` → RenderWorld h; `Listen()` → SoundListener |
| `Light` (Inherits Entity) | `New(kind, Optional color = &HFFFFFF, Optional intensity = -1)`; `Tint(color, intensity, Optional ground = 0)`; `Reach(distance)`; `Cone(angle, Optional penumbra = 0.2)`; `CastShadows(Optional size = 1024, Optional range = 20)` |
| `Material` | Public fields `Color = &HFFFFFF`, `Metalness = 0`, `Roughness = 0.5`, `Emissive = 0`, `Glow = 1`, `Alpha = 1`, `Map As Texture = Nothing`; `New()`; `ApplyTo(e As Entity)` (calls EntityColor, EntityPBR, EntityEmissive, EntityAlpha, EntityTexture) |
| `Texture` | `New(handle)`; Shared `Load(path) As Texture`, `FromImage(image) As Texture`; `Handle`; `Repeat(u, v)`; `Free()` |

---

## 6. Model contract (interpreter and Node model mode; B1, B2, B5)

**6.1 One operation list for both engines.** The JS model (B1/B2) runs these three calls, and the Go port (B5) runs the same arithmetic in the same order:

| Builtin | three operation |
|---|---|
| PositionEntity, local | `obj.position.set(x, y, z)` |
| PositionEntity, global with a parent | `obj.position.copy(parent.worldToLocal(v.set(x, y, z)))` (`Object3D.js:677-683`) |
| MoveEntity | `obj.translateX(x); obj.translateY(y); obj.translateZ(z)` (`:608-655`) |
| TranslateEntity | `obj.position.x += x; obj.position.y += y; obj.position.z += z` |
| RotateEntity | `obj.rotation.set(p·D2R, y·D2R, r·D2R)`, then three sets the quaternion (`Quaternion.js:325-330`, the YXZ branch, P6-9) |
| TurnEntity | `obj.quaternion.multiply(q.setFromEuler(e.set(p·D2R, y·D2R, r·D2R)))`, then three sets the rotation (`Euler.js:328`, `:189`) |
| ScaleEntity | `obj.scale.set(x, y, z)` |
| PointEntity, LookAt | `obj.lookAt(x, y, z)` with the camera and light branch (`Object3D.js:694-734`) |
| EntityParent, keepWorld | `(parent ?? scene).attach(obj)` (`:874-908`) |
| EntityParent, not keepWorld | `(parent ?? scene).add(obj)` (`:746`) |
| EntityX/Y/Z, local | `obj.position.x / y / z` |
| EntityX/Y/Z, global | `obj.updateWorldMatrix(true, false)`; `matrixWorld.elements[12 / 13 / 14]` |
| EntityPitch/Yaw/Roll | `obj.rotation.x / y / z · R2D` |
| EntityDistance | `Math.sqrt(dx·dx + dy·dy + dz·dz)` of the two world positions (`Vector3.distanceTo`) |
| CopyEntity | `obj.clone()` added to the scene |

- `D2R = Math.PI / 180` and `R2D = 180 / Math.PI`, as three's `MathUtils`.
- Go computes both at run time from a float64 variable that holds `math.Pi`. A constant expression would round only once and could differ in the last bit.
- In Go, every product that feeds an addition is wrapped in `float64(…)`. That stops fused multiply-add on arm64 (Go spec, "Floating-point operators").

**6.2 Go port API** (`internal/wasbas/host/g3dmath.go`, B5):

```go
type Vec3 struct{ X, Y, Z float64 }
type Quat struct{ X, Y, Z, W float64 }
type Mat4 [16]float64 // column-major, three's elements order

func QuatFromEuler(x, y, z float64) Quat              // Quaternion.js:325-330 (YXZ branch)
func QuatFromAxisAngle(axis Vec3, angle float64) Quat // Quaternion.js:378-391
func QuatFromRotationMatrix(m Mat4) Quat              // Quaternion.js:399
func (a Quat) Mul(b Quat) Quat                        // multiplyQuaternions, Quaternion.js:686
func EulerFromQuat(q Quat) (x, y, z float64)          // makeRotationFromQuaternion + the YXZ case of Euler.setFromRotationMatrix
func (v Vec3) ApplyQuat(q Quat) Vec3                  // Vector3.js:471
func (v Vec3) ApplyMat4(m Mat4) Vec3                  // Vector3.js:450
func Compose(p Vec3, q Quat, s Vec3) Mat4             // Matrix4.js:1022-1056
func (m Mat4) Decompose() (Vec3, Quat, Vec3)          // Matrix4.js:1071-1121
func (a Mat4) Mul(b Mat4) Mat4                        // multiplyMatrices, Matrix4.js:562
func (m Mat4) Invert() Mat4                           // Matrix4.js:735
func LookAt(eye, target, up Vec3) Mat4                // Matrix4.js:483 (rotation part)
```

- The model keeps per entity: kind, parent, ordered children, position, quaternion, Euler rotation (re-derived after every quaternion change, as three's change callbacks do), scale and visibility.
- It also keeps the body record, the built-mesh vertex and triangle counts, the point count and the `FindChild` memo.
- The scene is the identity matrix.

**6.3 Model-mode table.** These hold identically in `host/g3d.go`/`g3dphys.go` (Go) and in `gfx3d.js`/`physics.js` when `host.g3dModel` is true. Node's `runModule` sets that by default.
- `CameraPick`, `CameraProject` and every picked or projected value: 0.
- `LoadMesh`:
  - 52 for an invalid path or extension;
  - 53 when the assets lack the path;
  - otherwise a new entity of kind `model` with no geometry.
- `LoadTexture`: 52 or 53 like `LoadImage`, otherwise a new texture handle.
- `FindChild`: the memoised placeholder child. `AnimationCount`: 0. `Animate`, `EmitBurst` and emitter simulation: no effect.
- Physics: bodies are recorded. `SetVelocity` stores and `Velocity*` reads the stored value. `PhysicsStep` and `ApplyImpulse` do nothing. `BodySleeping` is False. `CollisionCount` is 0.
- `EmitSound` and `SoundListener`: validation and logging only.

**6.4 Dispatch.**
- `interp/hostcall.go:78-133` sends every row with `Phase == 6` to the new `g3dCall` in `interp/g3d.go`, before `mediaCall` (`:126-130`).
- `g3dCall` records through `Media.Record` (`host/media.go:486`), so rounding (P6-11) applies.
- The asset rows follow the `LoadSound` path (`host/media.go:431-441`). `CreateTexture` checks the image table of `Media`. `EmitSound` checks its sound table.

**6.5 Determinism.** Handle counters, child order and memo keys never depend on Go map order. Physics is not modelled, so goldens never contain physics results.

---

## 7. Real 3D runtime contract (Part C, with B1's call sites)

**7.1 Device hooks** (`gfx-webgl.js`, C1):

```js
context()            // the WebGL2RenderingContext, or null while the context is lost
beginExternal()      // draws the pending batch; the caller may then change any GL state
endExternal()        // restores the device state below; the next 2D draw works unchanged
drawLayer(tex, w, h) // draws the WebGLTexture tex (w x h, origin bottom-left, display-ready sRGB bytes)
                     // over the whole back buffer: no 2D camera, white tint, blend mode 0, then draws at once
```

- `build()` (`:165-214`) keeps `gpu.program`, `gpu.vao` and `gpu.vbo`. Today it creates the VAO (`:177`) and the buffer (`:178`) but does not keep them.
- `endExternal()` does all of this:
  - `useProgram(gpu.program)`, `bindVertexArray(gpu.vao)`, `bindBuffer(ARRAY_BUFFER, gpu.vbo)`;
  - `activeTexture(TEXTURE0)` and the three `pixelStorei` calls of `:187-189`;
  - `enable(BLEND)`;
  - `disable` of `DEPTH_TEST`, `CULL_FACE`, `SCISSOR_TEST` and `STENCIL_TEST`;
  - `colorMask(true, true, true, true)`;
  - `glBlend = -1`;
  - `bindFramebuffer(FRAMEBUFFER, gpu.back)` and `viewport(0, 0, w, h)`.
- `drawLayer` samples v from 1 at the top to 0 at the bottom.

**7.2 Render pipeline** (`gfx3d-render.js`, C2):
- `R.g3dRender.frame(g, camRec, device)` keeps one `WebGLRenderer` per device in a `WeakMap`, created with `{canvas, context: device.context(), antialias: false}` (`WebGLRenderer.js:98-112`).
- The device must never resize the renderer. Nobody calls `setSize` or `setPixelRatio`.
- One frame:
  1. `device.beginExternal()`;
  2. `renderer.resetState()`;
  3. resize the targets to `host.gfx.width × height`, and set the camera aspect;
  4. rebuild the environment if the sky changed (`PMREMGenerator.fromScene` of the sky scene; `scene.environmentIntensity`);
  5. render the scene into the MSAA target (P6-7);
  6. run bloom if its strength is above 0;
  7. run the `OutputShader` pass (ACES filmic, `toneMappingExposure`, sRGB) into the output target;
  8. `renderer.resetState()`;
  9. `device.endExternal()`;
  10. `device.drawLayer(renderer.properties.get(out.texture).__webglTexture, w, h)`.
- The sky is either a gradient dome (a `ShaderMaterial` with `BackSide`, no fog, no depth write) or `Sky` with the sun direction from `WorldSun`.
- Shadows use `renderer.shadowMap.enabled` and the soft type that three 0.186.1 supports without a deprecation warning. A directional light's shadow box is ±range around its target.
- `R.g3dRender.dispose(g)` frees the targets, geometries, materials and textures of a run. C2 calls it from the runner when a run ends or is dropped, and `gfx3d.js` calls it from `ClearWorld`.

**7.3 Call sites B1 writes in `gfx3d.js`** (run only when `!host.g3dModel`). C implements them with these exact names:

| Call | Owner |
|---|---|
| `R.g3dRender.frame(g, camRec, device)`, `R.g3dRender.dispose(g)` | C2 |
| `R.g3dAssets.parseMesh(bytes, ext)` → `Promise<{root: Object3D, clips: AnimationClip[]}>`; rejects with `WasBasRuntimeError(73 or 53, -1, detail)` | C3 |
| `R.g3dAssets.textureFromRGBA(w, h, rgba)` → `Texture` | C3 |
| `R.g3dAssets.findChild(rec, name)` → `Object3D` or null; `R.g3dAssets.animate(g, rec, clip, speed)`; `R.g3dAssets.clipCount(rec)`; `R.g3dAssets.advance(g, dt)` | C3 |
| `R.g3dFx.pick(g, cam, x, y, w, h)` → `{obj, point}` or null; `R.g3dFx.project(cam, x, y, z, w, h)` → `{x, y}` | C4 |
| `R.g3dFx.createEmitter(max, texture)`, `R.g3dFx.configure(rec, field, values)`, `R.g3dFx.burst(rec, n)`, `R.g3dFx.createPoints(size)`, `R.g3dFx.addPoint(rec, x, y, z, color)`, `R.g3dFx.advance(g, dt)` | C4 |

- `host.g3d` is created by `R.createG3dScene(host, options)` on the first `wb_g3d` call. It holds `three`, `scene`, `entities` (handle → record `{h, kind, obj}`), `handleOf` (a `WeakMap` from `Object3D` to handle), `textures`, `world` (the settings) and `model`.
- `host.g3dScene()` returns it and creates it if needed. Physics uses this.
- Kinds are `pivot`, `mesh`, `built`, `camera`, `light`, `emitter`, `points`, `model` and `child`.
- `RenderWorld`, in this order:
  1. advance animations and emitters by `host.gfx.dt`;
  2. call `host.snd.spatial(posOf, listenerPose)` when it exists (D2);
  3. draw.
- `host.assetKinds.mesh` and `host.assetKinds.texture` (browser), and `host.assetPerformers.mesh` and `.texture` (Node), are registered in `gfx3d.js`. The Node real-mode performer returns a `Promise`.

**7.4 Loaders** (C3):
- GLB and glTF go through `GLTFLoader.parse` with `setMeshoptDecoder`. It first checks the JSON `extensionsRequired`. Draco, basisu and any extension GLTFLoader lacks give 73.
- A `.gltf` buffer or image URI that is not `data:` gives 73.
- OBJ and STL go through `OBJLoader.parse(text)` and `STLLoader.parse(arrayBuffer)`. Their default material is `MeshStandardMaterial` `0xcccccc`, roughness 0.6.
- A parse failure gives 53.
- Picking a loaded model returns the nearest registered ancestor (or the entity itself).
- In Node, GLB textures fail to decode and stay null. That is accepted.

**7.5 Picking, projection and particles** (C4):
- `pick` uses `Raycaster.setFromCamera` with `x / w · 2 − 1` and `−(y / h) · 2 + 1`. It tests visible, pickable meshes recursively. Points and emitters are never pickable.
- `project` returns screen pixels. A point behind the camera gives (−1, −1).
- An emitter is a `Points` object with a `ShaderMaterial` (additive, no depth write).
  - Particles start at the entity's world position, along its world +Y, within the spread cone. Their speed varies ±20%.
  - Colour and size blend from start to end over the particle's life.
  - Each emitter has its own `mulberry32` stream seeded with its handle.
- A point cloud uses `PointsMaterial` with a round sprite generated in JS.

---

## 8. Physics and positional audio contract (Part D)

**8.1 Rapier bridge** (`physics.js`, D1, real mode only):
- One `World` per run, with gravity from `PhysicsGravity`. The world is created on the first `wb_phys` call.
- Colliders come from the entity's geometry bounding box in local space, times its world scale, at `AddBody` time:
  - box: half extents;
  - sphere: the largest half extent;
  - capsule: radius from X/Z, half height = Y half − radius;
  - cylinder and cone: radius from X/Z, Y half height;
  - hull: the scaled vertices;
  - mesh: the scaled triangles, `static` or `kinematic` only.
- Dynamic bodies use `setMass(mass)`. Later `ScaleEntity` calls do not change the collider.
- `PhysicsStep dt`:
  1. add `dt` to the accumulator;
  2. set kinematic targets from their entities;
  3. while the accumulator holds at least 1/60 s and fewer than 5 steps ran, `world.step(eventQueue)` and subtract 1/60;
  4. copy each dynamic body's pose to its top-level entity;
  5. collect the contact-start events of these steps, at most 64, in Rapier's order. `CollisionSpeed` is `|v_a − v_b|` after the step.
- A transform setter on an entity with a dynamic body moves the body (`setTranslation` / `setRotation`) and wakes it.
- **Drop stage** (exit 3) in `scripts/test-wasbas.mjs`:
  - it builds `scripts/wasbas/testdata/g3d-drop.bas` and runs it twice with `{g3dModel: false, recordCommands: true, maxFrames: 600}`;
  - the program drops 20 boxes on a static floor and steps 1/60 per frame;
  - it prints `settled` once all bodies sleep, or every speed is below 0.05;
  - it prints the positions rounded to millimetres;
  - both runs must print `settled` and give identical stdout and command logs.

**8.2 Positional voices** (`audio.js`, D2):
- `dev.play` (`audio.js:177-201`) gains an optional spatial argument. A spatial voice routes gain → `PannerNode` (`panningModel 'HRTF'`, `distanceModel 'inverse'`, `refDistance 3`, `rolloffFactor 1`, `maxDistance 200`) → master. It sets `loop` when asked.
- The voice remembers its entity. `host.snd.spatial(posOf, pose)` sets every live spatial voice's position. A voice whose entity was freed keeps its last position. The function also sets the context listener from the pose (position, forward −Z, up +Y).
- The 32-voice cap (`VOICES_MAX`) covers all voices.

---

## 9. Diagnostics and errors (B4)

| Code | Where it is raised | Text |
|---|---|---|
| rt 73 | real runtime only (P6-12) | Advanced feature unavailable |
| WB6006 | sema, a string literal argument of `LoadMesh` | Mesh file '{path}' has an unsupported format; use .glb, .gltf, .obj or .stl |
| WB2501 | sema, a string literal for `AddBody` kind or shape, `CreateLight` kind or `EntityTexture` slot | '{value}' is not a valid {what}; use {choices} |

- WB2501 `what` and `choices`: `body kind` / `dynamic, static or kinematic`; `body shape` / `box, sphere, capsule, cylinder, cone, hull or mesh`; `light kind` / `ambient, hemisphere, directional, point or spot`; `texture slot` / `color, emissive, normal, roughness or bump`.
- `sema/g3dcheck.go` holds the table. One call from the builtin-call check runs it. B4 finds that site and names it in its impact step.
- Real-only errors: 73; 53 for an asset that exists but does not decode; 5 for `AddBody` on a loaded mesh without geometry; 9 from a `Collision*` index that is valid in the real runtime but not in the model.
- The tests: `diag_test.go` `TestRuntimeMessage` gets row 73; `prelude/exceptions_test.go` `TestRuntimeMessages` stays green; `ui/desktop_wasbas_i18n_test.go` `TestWasBasTranslations` checks the new keys.

---

## 10. Demos and demo assets (Part F)

**10.1 Demo assets** (F1):
- `examples.go` embeds `*/assets/*` too. `Detail` gains `Assets []Asset` with `Path` (`src`-relative: `assets/<name>`) and `Data []byte`.
- Allowed extensions are `.glb` and `.wav`. The caps are P6-15. `TestDemoMeta` enforces both.
- `handleWasBasExample` (`wasbas_handlers.go:301-322`) adds `assets: [{path, data}]`. Go's JSON writes `[]byte` as base64.
- `copyExample` (`wasbas-project.js:257-281`) uploads each asset with `POST /api/desktop/upload` (multipart field `file`, form `path` = `<project>/assets`) before it writes the manifest.
- `demoFiles` (`examples_test.go:72`) allows the `assets/` folder.
- `checkDemo` passes an `AssetLoader` over the embedded files to both interpreter runs (`examples_test.go:146`, `:158`). `runDemos` passes the same files as `assets`.
- F1's tests run on an in-memory `fstest.MapFS` and one editor-unit check with a fake `fetch`, so F1 does not wait for a demo.
- The security-agent reviews F1.

**10.2 Generated assets** (F2): `make-g3d-assets.mjs --demos` writes the WAVs and the orrery GLB. The WAVs are mono, 22,050 Hz, 16-bit, synthesized: impacts, a marble roll, a tick, a chime, a city hum loop, a siren and a whoosh. Every file stays within the caps.

**10.3 Common quality bar** (all three demos):
- `Screen 1280, 720` on the WebGL2 device.
- Frame budget (§18.1; the Claude browser pane runs its frame clock at about 32 Hz, P5b row k), measured over 10 s after a 3 s warm-up in the browser pane on the user's GPU:
  - the median frame interval is at most 1.1 × the interval of an empty frame loop in the same browser (31.2 ms in the pane), so the GPU keeps up;
  - the CPU work per frame (from the end of `Flip` to the end of the next `RenderWorld` and 2D overlay) averages ≤ 10 ms, 95th percentile ≤ 16 ms.
  - The demo's own HUD shows both (key `F` toggles it). A 60 Hz check in a normal Chrome is the user's optional sign-off.
- No script errors. No visible shadow acne or z-fighting in the review screenshots.
- A title and a controls hint as a 2D overlay. The hint fades after 5 s.
- Every `.bas` file has at most 300 lines (`examples_test.go:66`). Randomness comes from the demo's own LCG (`:69`).
- `meta.json` has de and en text. Tags match `^[a-z]+$`, so not `3d`. Orders are 28–30.
- `expect.json` uses 30–120 frames within the default step budget.
- The goldens come from the interpreter model (`-update`), so the demos print no picked or physics values.

**10.4 The three demos:**
1. **`cascade`: "Domino Cascade" / "Domino-Kaskade"** (F3).
   - At least 300 dominoes in a spiral with branches, two ramps, at least 40 marbles, at least 400 bodies.
   - A polished tile floor from a `CreateTexture` pattern (metalness 0.2, roughness 0.25).
   - `WorldSun` at 8–15° elevation, `WorldEnvironment`, a directional key light with `LightShadow` 2048, `WorldShadows True`.
   - Positional impact sounds: at least three variants, volume from `CollisionSpeed`, pitch jitter, at most 12 per frame.
   - A 20 s cinematic opening: crane, a dolly that follows the wave front, a low close-up, a top-down reveal. After it comes a drag orbit. A click drops a marble at `PickedX/Y/Z`. `R` resets.
   - The HUD shows "fallen / total".
2. **`orrery`: "Brass Orrery" / "Messing-Planetarium"** (F4).
   - The generated GLB has at least 5,000 triangles, at least three materials, 256² PNG textures (brushed brass, wood grain, star dial) and one clip that turns the planet arms and gears.
   - A warm spot key light with soft shadows, a cool rim point light and a hemisphere fill.
   - `WorldFogDensity` haze, a dust emitter (at least 2,000 particles) in the spot beam, subtle bloom on the emissive sun.
   - An orbit camera with inertia, wheel zoom, limits and an idle auto-turn.
   - A looping tick at the orrery. Clicking a planet (`CameraPick` plus `FindChild` names) plays a chime. Keys `1`–`3` set the speed.
3. **`neoncity`: "Neon City" / "Neon-Stadt"** (F5).
   - At least 500 buildings of varied height with an emissive window texture (`CreateTexture` from a 128² `SetPixel` image).
   - Wet streets (roughness 0.15, metalness 0.6), purple-blue `WorldFogDensity`, a night `WorldSky`, at least 3,000 star points.
   - Bloom with a strength of about 1.2.
   - At least 40 emissive flying cars on looping lanes with emitter trails, and rain (at least 5,000 particles).
   - A looped city hum emitted at the listener, positional whooshes and a distant siren.
   - A 60 s spline flyover, with keys for a free-fly camera.

**10.5 Review loop.**
- After each of F3–F5 lands green, the coordinator runs the demo in the browser pane. It takes screenshots at 3 s, 10 s and 25 s, plus one interaction.
- It checks §10.3 and §10.4 and writes a polish list.
- The coordinator folds the polish into the demo's own task (F3, F4 or F5): the File blocks get the polished files, and a dated "Polish folded in" note records the changes (CR-F8). There are no F6-F8 tasks.
- After at most two polish rounds per demo, the user sees the screenshots and decides.

---

## 11. Exit test and fixture (Part E, with C3's fixture)

- `make-g3d-assets.mjs --fixtures` (C3) writes `lit-cube.glb`: a 1 m cube with UVs and an embedded 64 × 64 PNG of red (#E02020) and yellow (#F0D020) checks, `MeshStandardMaterial`, roughness 0.6.
- It also writes `draco-required.glb`: a valid GLB whose `extensionsRequired` lists `KHR_draco_mesh_compression`.
- `TestWasBasG3dBrowser` (`internal/server/wasbas_g3d_browser_test.go`, E1) follows `wasbas_gfx_devices_browser_test.go:22-81`:
  - it uses `wbnbPageWith(t, s, wbgfxSwiftShader)`;
  - it writes the project with `assets/lit.glb`, read from `../wasbas/testdata/g3d/lit-cube.glb`;
  - the frozen program does `Screen 640, 360`, then a camera, a directional and an ambient light, `LoadMesh`, and a turn of 30° yaw and 20° pitch;
  - at frame 10 it calls `CameraPick(cam, 320, 180)`. If the result equals the mesh handle, it draws a blue 2D marker (`Rect 10, 10, 30, 30`) after every `RenderWorld`;
  - after `MouseHit(1)` it calls `CameraPick(cam, MouseX(), MouseY())`. If that equals the mesh handle, it draws a green marker (`Rect 600, 10, 30, 30`).
- The test checks, in order:
  1. `data-gfx` is `webgl2`;
  2. within 15 s: at least 200 red-class and at least 200 yellow-class pixels (hue classes, so lighting may vary), at least 20% of the frame differs from the clear colour, and at least 100 blue pixels;
  3. a real click at the frame centre gives at least 100 green pixels within 5 s;
  4. `window.fixtureErrors` is `[]`.
- Command: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasG3dBrowser -count=1 -timeout 15m`.

---

## 12. Docs (Part G, docs-agent)

- **G1:** the chapters `41-3d-scenes.md` (camera, lights, primitives, transforms, `RenderWorld`, overlay), `42-3d-look.md` (materials, textures, models, animation, sky, fog, shadows, bloom, particles), `43-physics.md` (bodies, steps, collisions, picking) and `44-3d-sound.md`. They go in the new part of P6-19. Each says what runs only in the browser and Node runtimes (D7).
- **G2:** reference entries for the A–E builtins and the `Camera3D` and `Entity` classes; appendices `a-compile-errors` (WB2501, WB6006) and `b-runtime-errors` (73).
- **G3:** reference entries F–W, the new `ref/h.md`, and the classes `Light`, `Material`, `Mesh` and `Texture`, with one heading per member, as for `List`.
- **G4:** `documentation/wasbas.md` (a P6 section and the vendor command); the spec record of P6-18; `manual.json` with `"language": "WasBas P6"` and `"coverage": "complete"`; a full `npm run build:wasbas-manual` (with the PDF).
- B3 sets `"coverage": "partial"` (`manual.json:6`). B3, B4 and G1–G3 rebuild with `npm run build:wasbas-manual -- --html-only`, so `TestFresh` stays green (`fresh_test.go:52-71`).

---

## 13. Test policy and commands (P6-20: minimal tests)

| Task | Minimal tests it adds (and no more) |
|---|---|
| A1 | `node scripts/build-wasbas-vendor.mjs --check` exits 0 after the Generate step |
| A2 | `test-g3d-unit.mjs`: (1) `importModules` on a hand-built module with imports from `wb` and `wb_g3d` gives `["wb", "wb_g3d"]`, and garbage gives `null`; (2) `scriptsFor(["wb_phys"], true)` order and deduplication; `scriptsFor(["wb_g3d"], false)` has no real-only files |
| A3 | `test-g3d-unit.mjs`: with a fake env, a `wb_g3d` module calls `loadScripts` before `createHost`; a console module never calls it; a rejected load posts a trap `load: <file>` |
| A4 | `test-g3d-unit.mjs`: `loadVendorNode(['three-core.iife.js'])` defines `WasBasThree.Object3D` |
| B1 | `host_test.go` row counts (194 at `:12-13` and `:135`) and a new `TestP6Rows` (names, signatures, flags of 93–175); `TestJSSyncImports` with the pair `{"wb_g3d", "gfx3d.js"}`; one `cmdlog` check that a `wb_g3d` f64 is rounded and a `wb_gfx` one is not |
| B2 | `TestP6Rows` extended to 176–193; pair `{"wb_phys", "physics.js"}` |
| B3 | `TestTableOrder` (+ `p6Order`), `TestRegistryInvariants` (categories `3d` and `physics`, phase set {1, 3, 4, 6}, Phase 6 host imports allowed at `builtins_test.go:86`, `:92`, `:101`), new `TestP6Bindings` (one builtin per Phase 6 row) |
| B4 | two rows each in the sema diagnostics test (WB6006 for `LoadMesh("assets/a.fbx")`, WB2501 for `AddBody e, "dinamic", "box"`), with no error for a variable argument; `TestRuntimeMessage` row 73; `TestWasBasTranslations` |
| B5 | `TestG3dTransformsMatchThree`: replays `host/testdata/g3d_transforms.json` (generated by `scripts/wasbas/g3d-capture.mjs` with the real three: about 12 operation sequences covering every row of §6.1) and compares within 1e-9 |
| B6 | `prelude/g3d_test.go`: a program that uses every class compiles at L1 and builds IDE-Run; a program with its own `Class Light` still compiles |
| B7 | `g3d_` prefix; four cases of at most 80 lines that print values ×1000 rounded with `CLng`: `g3d_transforms`, `g3d_handles` (counters, errors 5, 7 and 9 through `Try`), `g3d_classes`, `g3d_model` (§6.3 values, `EmitSound` errors). Go `TestConformance` and Node `npm run test:wasbas` both run them |
| C1 | `test-runtime-unit.mjs` with `fakeGLCanvas` (`:697-800`): after `beginExternal` and foreign GL calls, `endExternal` rebinds the program, VAO, buffer and back framebuffer |
| C2 | none in Node (no WebGL). Covered by E1 and the batch-6 smoke (§15) |
| C3 | `test-g3d-unit.mjs` real mode: `parseMesh(lit-cube.glb)` gives one mesh with a `MeshStandardMaterial`; `draco-required.glb` rejects with 73 |
| C4 | `test-g3d-unit.mjs` real mode: `CameraPick` through the screen centre hits a cube 5 m in front, gives its handle, and `PickedZ` is within 0.01 of the front face |
| D1 | the drop stage of §8.1 |
| D2 | `test-g3d-unit.mjs`: with a fake audio device, `EmitSound` plays a spatial voice and `spatial()` passes the entity's world position |
| E1 | `TestWasBasG3dBrowser` |
| F1 | the `fstest` asset test, the cap check in `TestDemoMeta`, one editor-unit upload check |
| F3–F5 | `TestDemos` with the new goldens, and `npm run test:wasbas` (the demo stage) |
| G1–G4 | `TestCoverage`, `TestFresh`, the manual `examples_test.go` |

- **Conformance programs** have at most 80 lines. Line 1 is a comment. The `.out` file ends with a newline.
- **Fix what you break.** An existing test that a change breaks is fixed in that task, and the plan names it.

**Commands** (run from the repo root; always scoped; Go commands start with `GOCACHE=D:/gocache GOTMPDIR=D:/gotmp`):
- registry and JS sync: `go test ./internal/wasbas/host -count=1`;
- builtins: `go test ./internal/wasbas/builtins -count=1`;
- sema, diag and prelude: `go test ./internal/wasbas/sema ./internal/wasbas/diag ./internal/wasbas/prelude -count=1`;
- debug map: `go test ./internal/wasbas/codegen -run '(?i)(modules|debugmap)' -count=1`;
- interpreter: `go test ./internal/wasbas/interp -count=1`;
- new conformance cases: `go test ./internal/wasbas/conformance -run '(?i)TestConformance/cases/g3d_' -count=1`;
- demos: `go test ./internal/wasbas/examples -count=1`; Generate with `-update` appended;
- handbook: `go test ./internal/wasbas/manual -count=1`;
- i18n: `go test ./ui -run '(?i)(TestWasBasTranslations)' -count=1`;
- server: `go test ./internal/server -run '(?i)(TestWasBasExample|TestWasBasRunner)' -count=1`;
- Node: `npm run test:wasbas`, `node scripts/wasbas/test-g3d-unit.mjs`, `node scripts/build-wasbas-vendor.mjs --check`;
- format and vet: `gofmt -l internal/wasbas internal/server ui` (prints nothing) and `go vet ./internal/wasbas/...`.

**After each batch:** `go test ./internal/wasbas/... -count=1`, `npm run test:wasbas`, gofmt and vet.

**Never run** `go build ./...` or a repo-wide `go test ./...`. Group `-run` patterns as `(?i)(a|b)`.

**Known foreign failures:** report them; do not fix them. A failure in a file that no P6 task touched is foreign.

---

## 14. Commit procedure

**Who does what:**
- the maker-agent writes code and runs dry runs;
- the test-agent runs the tests;
- the reader-agent does the one combined review of each ★ batch;
- the security-agent reviews A3 (scripts loaded into the sandbox) and F1 (binary assets into the workspace);
- the docs-agent writes G1–G4;
- the coordinator only coordinates and does the browser-pane reviews of §10.5.

**Repo concurrency** (other Claude sessions commit in the same checkout):
- Nobody runs `git add`, `git commit`, `git stash`, `git reset`, `git checkout`, `git restore` or `git clean`. Nobody pushes.
- A task commits only its own paths, through `bash C:/disposable/wasbas/commit-paths.sh -m "<type>(wasbas): <summary>" -- <every path the task wrote>`.
- Foreign dirty files (for example `assets/minigolf/**`) are never touched.

**GitNexus:**
- Before editing an existing symbol, run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "<symbol>" --direction upstream --repo .`. Use one call per symbol.
  - On HIGH or CRITICAL: stop and report.
  - On UNKNOWN (expected for most WasBas JS symbols): confirm the callers with a scoped `git grep -n` and continue.
- **P6 hot spots:**
  - core.js: `createHost`, `record`, `defineImport`;
  - runner.js: `start`, `decodeAsset`, `assetReply`, `drop`, `finish`, `boot`;
  - node-host: `runModule`;
  - `createWebGLDevice`, `build`;
  - audio.js: `installAudio`, `createAudioDevice`;
  - Go: `Registry`, `collect`, `hostCall`, `record` (cmdlog), `modules` (codegen), `Prefixes`;
  - examples: `Detail`, `checkDemo`;
  - server: `handleWasBasExample`;
  - IDE: `copyExample`.
- **Ambiguous names** that exist elsewhere in the repo: `start`, `finish`, `drop`, `record`, `build`, `modules`, `collect`, `Detail`. Expect HIGH or ambiguous results for them, as in P5.

**Each commit:**
- First run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .`. PARTIAL is expected (foreign dirty files); note it in the report.
- One commit per task. The types are `feat`, `test` and `docs`.

---

## 15. Task index and batches

| Part | Tasks (outline; the part file is authoritative) |
|---|---|
| A | **A1** vendor script, bundles, manifest, licences, npm scripts, check step · **A2** core loading API, host options, `res_i32` detail, Node sound performer, `test-g3d-unit.mjs` · **A3** runner on-demand loading and `assetKinds` · **A4** node-host loading, options and budget |
| B | **B1** `wb_g3d` rows, `gfx3d-scene.js`, `gfx3d.js` (model and real call sites), log rounding, debug-map module · **B2** `wb_phys` and `wb_snd` rows, `physics.js` model, `audio.js` defs · **B3** builtins with EN/DE docs, coverage partial · **B4** WB6006, WB2501, rt 73, i18n · **B5** Go model, Object3D port, capture script and table test · **B6** `g3d.bas` · **B7** `g3d_` conformance |
| C | **C1** device hooks · **C2** render pipeline and run-end dispose · **C3** loaders, textures, animation, generator with fixtures · **C4** picking, projection, particles, points |
| D | **D1** Rapier bridge and drop stage · **D2** HRTF voices |
| E | **E1** rod exit test |
| F | **F1** demo assets plumbing · **F2** demo asset generation · **F3** `cascade` · **F4** `orrery` · **F5** `neoncity` (review polish folded in, CR-F8) |
| G | **G1** chapters · **G2** reference A–E and appendices · **G3** reference F–W and classes · **G4** docs page, spec record, complete build |

| Batch | Tasks (in this order) | Needs |
|---|---|---|
| 1 ★ | A1, A2 | user go (P6-21) |
| 2 ★ | A3, A4, B1a, B1b | batch 1 |
| 3 ★ | B2, B3, B4 | batch 2 |
| 4 ★ | C1, C2, B5a | batch 3 (the order the dry run proved green) |
| 5 ★ | C3, C4 | batch 4; then a coordinator smoke: a 20-line program with a lit cube in the browser pane |
| 6 ★ | D1, D2, B5b, B6, B7 | batch 5 |
| 7 | E1, CR-C7, R1, R2 | batch 6 (E1 is the functional exit) |
| 8 ★ | F1, F2, G1, R3 | batch 7 (R3 needs coverage partial, so it runs after G1 and before G2a) |
| 9 | G2a, G2b, F3 | batch 8 (cascade as signed off) |
| 10 | G3a, G3b, F4 | batch 9 (orrery as signed off) |
| 11 | F5 | batch 10 (neoncity as signed off) |
| 12 | G4 | all demos signed off (closes P6) |

- The existing conformance programs, the 27 demos and every golden stay green and unchanged after each batch. No existing `expect.log` changes, because P6-11 rounds only P6 rows.

---

## 16. Risks and mitigations

| Risk | Mitigation |
|---|---|
| three and the device corrupt each other's GL state | `resetState` before and after; an explicit restore list (§7.1); C1's fake-GL check; E1 |
| Go and V8 digits differ (sin, atan2, fused multiply-add) | Rounded log (P6-11); conformance prints rounded values; the same operation order; `float64()` wrapping; the B5 table test |
| Rapier's 4.3 MB slows the first run | Loaded only for `wb_phys`; browser cache; the `loading` state |
| WebGL context loss | three's and the device's listeners; documented, not tested |
| Common names (`Light`, `Mesh`) pull `g3d.bas` into old programs | Dead-code elimination; user names win; B6 test; the repo corpus has no such identifiers |
| `TestJSSyncImports` turns red between rows and defs | B1 and B2 add the rows and the JS defs in the same task |
| Handbook coverage or freshness turns red mid-phase | `partial` from B3, `--html-only` rebuilds, `complete` in G4 |
| Demos miss 60 fps (400 bodies, shadows, bloom) | Budgets and HUD; review loop; fewer bodies or a smaller shadow map before cutting effects |
| Binary demo assets open a write path | Extension allow-list, caps, the existing upload route with its write scope, security review |
| Physics differs across machines | Goldens never hold physics results; the drop stage compares two runs in one process |
| Model and real runtime raise different errors | Rule P6-10; a documented real-only list (§9) |
| SwiftShader is slow or flaky in E1 | 640 × 360, one mesh, hue classes, 15 s budget |
| `__webglTexture` and Rapier compat are semi-internal | Exact version pins; `--check`; E1 catches a break |

---

## 17. Brief for the part writers (read all of it)

You write one part of the WasBas P6 implementation plan. You can only read files, so the plan comes back as your reply text (handback). The coordinator extracts it byte for byte from your transcript and applies it with `C:/disposable/wasbas/plan-dryrun/apply-step.mjs`, so the format rules are strict.

### Inputs (read before writing)

1. **The contract:** this file. Read all of it; it is binding. Never rename, retype or reinterpret anything it defines. Cross-part agreements exist only here and in the `## Contract for later parts` sections of the wave 1 and wave 2 plans.
2. **Research notes** in `C:/disposable/wasbas/p6/`: `decisions.md`, `recon/r1-runtime-1.md`, `recon/r2-compiler-1.md`, `recon/r3-vendor-1.md`. Line numbers may have moved, so always confirm them against the real file.
3. **The spec** sections listed in the header, and the P5 Part 0 §11–§15 for the process.
4. **The real code** in `C:/Users/Andi/Documents/repo/AuraGo`, including `node_modules/three` and `node_modules/@dimforge/rapier3d-compat` for the APIs you call. Read every file you modify and every API you call. A format example of a finished part plan is `docs/superpowers/plans/2026-12-10-wasbas-p5a-a-bench.md` (read its head and two tasks).
5. **Waves:**

| Part | Plan file | Wave | Reads first |
|---|---|---|---|
| A | `2026-12-11-wasbas-p6-a-vendor.md` | 1 | the real code |
| B | `2026-12-11-wasbas-p6-b-api.md` | 1 | the real code |
| C | `2026-12-11-wasbas-p6-c-render.md` | 2 | A, B |
| D | `2026-12-11-wasbas-p6-d-physics-audio.md` | 2 | A, B |
| E | `2026-12-11-wasbas-p6-e-exit.md` | 3 | C |
| F | `2026-12-11-wasbas-p6-f-demos.md` | 3 | B, C, D |
| G | `2026-12-11-wasbas-p6-g-docs.md` | 3 | B (and A–F for facts) |

- **Contract sections.** A, B and C start with `## Contract for later parts`:
  - **A:** the final `R.ON_DEMAND`, `R.scriptsFor`, `runModule` options, `loadVendorNode` and the `test-g3d-unit.mjs` helpers;
  - **B:** the record shape of `host.g3d` and `host.phys`, the real-mode call sites of §7.3 as written, the `host.snd` hooks, the conformance print helper;
  - **C:** the fixture paths, the generator's command line and its `--demos` extension point.
- **Old texts.** The code of earlier waves does not exist yet. Base your Old texts on the files as they will be after the earlier batches (§15 and the §3 shared-file order).

### Output format (machine-applied — follow exactly)

**Header.** Start your first reply with exactly this header, with nothing before it:

```
# WasBas P6 — Part X: <name>

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** …
**Architecture:** …
**Tech Stack:** …
**Files:** (every file this part creates or modifies, with one line of purpose)
---
```

**Change requests.** Next comes `## Part 0 change requests` (after the contract section, for A, B and C). It holds the exact proposed change, the evidence (file:line) and the reason. Write the plan as if the request were accepted. If there are none, write "None".

**Tasks.** Each task starts with a line `### Task X1: <title>`, then `**Files:**` (Create/Modify/Test lines), then steps, each a line `- [ ] **Step N: <title>**`. Write "minimal tests" in each task.

**New text file or full rewrite:**
- A line `` File: `relative/path` `` directly followed by ONE fenced code block with the complete file content.
- This includes test data, `.bas`, `.out`, `.json` and `.md` files.
- No placeholders, no "…", no "same as above". No `printf` or heredoc ever creates a file.

**Binary or generated files** (vendor bundles, `.glb`, `.wav`, `g3d_transforms.json`, `ui/wasbas-manual/**`, demo goldens) are never File blocks. A Generate step runs the generator, whose source is a File block.

**Edit of an existing file:**
- A line `` Edit: `relative/path` ``, then a line `Old:` followed by a fenced block with the exact current text. It must occur exactly once in the file as it will be at that step.
- Then a line `New:` followed by a fenced block with the replacement.
- Copy Old text byte-exact (spaces, tabs, quotes). Write LF; the tool keeps the target's line endings. Keep Old blocks small but unique.
- The header forms are exactly `` Edit: `path` `` and `` File: `path` ``, each on its own line. `` Edit `path`: `` is not parsed.

**Fences:** use ``` normally. If the content itself contains ```, use a longer fence (````).

**Commands:** put them in a fenced `bash` block, each followed by `Expected:` and the expected result. Run from the repo root. Go commands carry `GOCACHE=D:/gocache GOTMPDIR=D:/gotmp`.

**Order inside a task:** test first → run it and expect the stated failure → implementation → run it and expect PASS → commit.

**Generate steps:**
- The vendor build, the asset generator, the transform capture, `-update` goldens and handbook builds each stand in their own `bash` block. The step title starts with "Generate".
- Each Generate step gives a review checklist: sizes within caps, deterministic output (run twice, same SHA-256), no foreign paths changed.

**Impact step:** before a step that edits an existing Go or JS function, type or var, add a step that runs the impact command of §14 for that symbol, one call per symbol (a loop over symbols is allowed). It says what to do: on HIGH or CRITICAL stop and report; on UNKNOWN confirm with a scoped `git grep -n` and go on.

**Commit step** (every task ends with one):

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): <summary>" -- <every path the task wrote>
```

**Commit lines:**
- A commit line names every path explicitly.
- For generated sets known only after the run, a step may use a path-scoped expansion such as `$(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)` or `-- internal/wasbas/examples/cascade`.
- Never use a path-less expansion and never a placeholder such as `<each path …>`.
- Out-of-repo files (`C:/disposable/…`) are never in a commit line, and their File blocks come last in a task.

### Content rules

- **Complete code.** Every step has complete, working code. You cannot run anything; the coordinator dry-runs the plan in a scratch copy.
  - Use real import paths (module `aurago`) and real names.
  - Go must be gofmt-clean (tabs).
- **Standard library only** in Go and in `scripts/`. The runtime uses only the vendor globals of P6-4.
  - Never write backslash-u in Go source (use `\x5c` or rune values), and never in JS (use `String.fromCodePoint`).
  - JS under `scripts/` is ES modules. Runtime files are classic scripts in the `(function () { 'use strict'; … })();` style of `audio.js`.
- **File sizes.** Go files stay under about 800 lines. Runtime JS files stay under 1,100 lines, and their tasks add them to `BUDGET_FILES`.
- **Minimal tests** (P6-20, §13): exactly the tests §13 lists, plus what a reviewer needs to trust a tricky change. No stress, fuzz, property or per-builtin suites.
- **Fix what you break.** Every existing test your change breaks is fixed inside the task that breaks it. Say which test breaks and why.
- **Shared checkout.** Tasks touch only their listed files. Never run `go build ./...` or a repo-wide `go test ./...`. Scope every command, and group `-run` patterns as `(?i)(a|b)`.
- **No external assets.** Nothing comes from the network: no fonts, libraries, models or sounds. All assets come from our own generator.
- **English** identifiers, comments and messages. Builtin `DocDE` and the de text of `meta.json` are German.
- **Demo code** (F) reads like a showcase: named constants, small Subs, comments that explain the scene. It stays within the §10 bars.

### Size and chunks

- Deliver the part in chunks of at most about 70 KB per reply. End every reply except the last with a line `<!-- CONTINUES AFTER TASK X<n> -->` and stop. The coordinator answers "continue", and you write the next tasks without repeating the header.
- Never cut a task in half. A very large task may be split as X3a/X3b only if you renumber contiguously and state the batch of each task in the first chunk.
- Your last reply ends with `## Self-review`: Part 0 coverage for your part, a placeholder scan, a check of names and signatures against §5–§9, and the Generate and commit-line check. Keep it short.

---

## 18. Change requests accepted during planning

### 18.1 Coordinator decisions on the Part 0 draft (2026-12-11)

- **D6 ImageBuffer:** accepted as written. Textures come from image handles (`CreateTexture`); drawing 2D commands into an image is P7.
- **D7 Euler order:** YXZ (P6-9 changed). §6.1 and §6.2 cite the YXZ branches. B5's capture script sets `rotation.order = 'YXZ'` on its objects. Entities get `rotation.reorder('YXZ')` when they get a handle (B1, C3 `FindChild`/`LoadMesh`).
- **D10 binary demo assets:** accepted as P6-15 (base64 in the example detail, upload through `/api/desktop/upload`, extension allow-list and caps); the security-agent reviews F1.
- **§10.3 frame budget:** frame interval against the empty-loop interval plus CPU work per frame, because the browser pane caps its frame clock at about 32 Hz (measured in P5b). A 60 Hz run is the user's optional check.

### 18.2 Change requests and errata accepted from the part plans, the dry run and the reviews (2026-12-11)

The part plans hold the exact text of each item; this list records that it was accepted.

- **Part A:**
  - CR-A1: `createHost` sets `host.assetKinds = {}`.
  - CR-A2: `perform()` and `performers.asset` return the performer's result.
  - CR-A3: runner null-host guards; `requestFrame` after `createHost`; the loader refuses non-table entries and shares in-flight loads.
  - Security hardening:
    - `createHost` failure traps with `createHost: …`;
    - an import-count bound in the import parser;
    - a 30 s script-load timeout;
    - asset error detail only for known kinds, at most 200 characters.
- **Part B:**
  - CR-B1: pins of 176 rows (B1b) and 194 rows (B2).
  - CR-B2: the splits B1a/B1b and B5a/B5b.
  - CR-B3: CopyEntity accepts pivot, mesh, built, model and child.
  - CR-B4: start poses. The hemisphere light starts at (0, 1, 0), the rest at the origin, and the directional/spot target at (0, 0, −1).
  - CR-B5: LightShadow owns the shadow camera.
  - B4 deviation: WB2501 and WB6006 expectations in `testdata/sema/p6_g3d.bas`.
  - B5a deviation: the capture drives the real `gfx3d.js` in model mode on the vendored three (supersedes D7's "the capture sets rotation.order").
  - B5b/B6/B7 additions: `TestG3dCall`, `prelude_test.go` `uses["g3d"]`, and the `g3d_` conformance prefix.
  - Coordinator erratum: the matrix helper is `g.worldOf(obj)`; `g.world` is the settings object.
- **Part C:**
  - CR-C1: frame size from the device canvas.
  - CR-C2: `R.g3dRender.own` and `viewCamera`.
  - CR-C3: shadow bias and normal offset per directional box, PCF radius 2.
  - CR-C4: `beginExternal` unbinds the VAO; `endExternal` restores FUNC_ADD and clears the batch texture; `drawLayer` covers the back buffer.
  - CR-C5: eight semantics rules.
  - CR-C6: `.gitattributes` binary rule for `testdata/g3d/*.glb`.
  - Generator exports `synth()`; `GlbBuilder.primitive` returns its primitive.
  - **CR-C7:**
    - the Sky radiance is scaled by 0.1;
    - a subtractive bloom high pass clamped at 8;
    - with `WorldSun`: a directional light of 3 at exposure 1, bloom threshold 1.5.
    - Smoke run 2 passed every probe gate.
  - Smoke program erratum: Boolean parameters take `True`/`False`.
- **Part D:**
  - CR-D1: `CollisionSpeed` from velocities before the step.
  - CR-D2: one live Rapier world per page, `sim.dispose()`.
  - CR-D3: EmitSound passes the start position.
  - CR-D4: the drop stage needs floor hits ≥ 20, fastest ≥ 2000 mm/s and 10 calm frames.
  - CR-D5: the step backlog resets after 5 steps.
- **Part E:**
  - CR-E1: the frozen program builds in-process before Chrome starts.
  - CR-E2: no green marker before the click.
- **Part F:**
  - CR-F1: the embed line changes in F2, not F1 (an embed pattern without a match does not compile).
  - CR-F2: `.gitattributes` marks `examples/*/assets/*.glb` and `*.wav` binary.
  - CR-F3: the three demo ids stay pending (`pendingDemos`) until their own task.
  - CR-F4: the editor-unit upload check lives in `test-desktop-projects.mjs`.
  - CR-F5: `wasbas_handlers_test.go` stays unchanged.
  - CR-F6: a read-only gallery preview has no asset root, so the demos' loads stop with error 53. Accepted as a documented limitation (G3a `LoadMesh` entry, G4 "Known limits"); a preview asset source is a P7 follow-up.
  - CR-F7: the sound inventory is the F.3 table (clack1-3, knock, roll; `rain.wav` added).
  - CR-F8: there are no F6-F8 tasks. After each demo's browser review the coordinator folds the polished files into that demo's File blocks in F3-F5 and adds a dated "Polish folded in" note; execution creates each demo in its final state. The user's sign-off of the three demos gates G4. §10.5, §11 (row F), §15 and batches 10-12 read accordingly.
  - Errata from the dry runs: F2 needs a `//` line before `//go:embed` (gofmt); F3 renames `domH` to `domEnt` (case clash with `DOMH`); `expect.log` is git-ignored (`*.log`), so the commit lines name it; the cascade has 377 dominoes (about 440 bodies); the F5 siren started at frame 1 (`policeX` start value).
  - Deviations from §10.4, for the user's sign-off: `cascade` sun elevation 17° (§10.4: 8-15°), chosen in the review for readable shadows; `roll.wav` plays as a one-shot, not looped per marble.
- **Part G:**
  - CR-G1: the new handbook part has the id `3d` and the colour #0e7490.
  - CR-G2: G2 and G3 are split into G2a/G2b and G3a/G3b.
  - CR-G3 (deferred): `{{signatures}}` prints the category `3d` in lower case (`capitalize` in `markdown.mjs`); the one-line fix moves to the next handbook task, because it changes the hashed sources and forces another PDF build.
  - CR-G4: P6-18 cites `package.json:106`, `:135` and `:152`; G4 Step 1 re-checks them with `grep -n`.
  - CR-G5: §16 of the spec names the real rod test command and its `AURAGO_RUN_BROWSER_SMOKE=1` gate.
  - Errata from the dry runs: G1 adds 57 examples (not 64); G3a Step 5 names `documentation/wasbas-manual/manual.json` in full; the PDF carries one Type 3 font, as the P5 book already did. The full G4 build gave 1,224 pages with 1,639 examples.
- **Review 1, addendum R:**
  - R1: copies un-own shared materials; FreeEntity disposes the subtree's owned GPU resources; a normal end stops looped voices; the Rapier world is freed at run end; `initVendor` is retried for `wb_phys`; FindChild never returns 0 (a placeholder child) and checks the entity cap.
  - R2: `g3d_transforms` reads the global position.
- **Text corrections:**
  - "Forward is −Z for every entity" means three's camera branch of lookAt applied to every kind; three's own mesh branch points +Z at the target.
  - §16: four manual examples use `Light` as an identifier. They pull `g3d.bas` in and still pass `TestExamples`.
  - `Material.Map` pulls the collections prelude in through the fixpoint scan; `pruneUnreachable` drops it.

---

## 19. Execution record (2026-12-11)

**Go:** the user signed off the three demos as they are ("Ja, ausführen"). That includes the Neon City bloom wash at 37–42 s, the cascade sun at 17° and `roll.wav` as a one-shot.

**Commits on local main (not pushed):** 35 task commits `a5ae00447` (A1) .. `c1a87c0c6` (G4) in the §15 batch order, then the review fix `c92a09838`.

| Batch | Tasks → commits |
|---|---|
| 1–2 | A1 a5ae00447, A2 8c2b52aa5, A3 620f6ddfe, A4 d5bc88700, B1a 90999f6ab, B1b 4adc60278 |
| 3–4 | B2 fc8c18228, B3 609a009c5, B4 4cac33ac1, C1 0c5a4e775, C2 abfae1a49, B5a ba234546e |
| 5–6 | C3 e66725c3e, C4 1702924e3, D1 72bb37e35, D2 490cc7139, B5b f942e506d, B6 3001ca671, B7 e461a901c |
| 7 | E1 3832f20d6, CR-C7 4b975e4c7, R1 3b0bec48a, R2 9d2955920 |
| 8 | F1 8af529e11, F2 9d426ad34, G1 d23978e31, R3 4138cde70 |
| 9 | G2a 3c614a9c1, G2b 583248f33, F3 b100bc35e |
| 10 | G3a 30dc62c14, G3b b8b655c5f, F4 569439367 |
| 11–12 | F5 a8f86721e, G4 c1a87c0c6 |

**How it ran:**
- Each task ran through `C:/disposable/wasbas/p6/exec/run-main.sh`: impacts, then `exec-task.sh` (apply, generate, plan commit block), then a replay comparison.
- 34 tasks equal the replay commits byte for byte. At G4 only the content hashes in `ui/wasbas-manual/build.json` and the PDF bytes differ (same size, 42,167,092 bytes).

**Impact:**
- The run stopped at A3: `flushStdout` (CRITICAL, 55) and `assetReply` (CRITICAL, 73).
- The user decided "Ja, WasBas-intern weiter". A HIGH or CRITICAL whose real callers are all WasBas paths is logged and passed. A real caller outside WasBas stops the run.
- Acknowledged:
  - A3 `flushStdout` and `assetReply`: nested functions of `createRunnerSession`; the graph links run through the generic names `finish`, `handle` and `requestFrame` into Storymaker and Pinball.
  - A4 `runModule` (HIGH, 15): the importers of `node-host.mjs` are all under `scripts/`.
  - The fix commit: `runModule` again.
- UNKNOWN on 79 symbol lines, confirmed by the plans' scoped `git grep`.

**detect-changes:**
- PARTIAL on every task, because of foreign dirty files (Beyond/Robinson, themes, bundles).
- For the docs-only tasks G2a, G2b, G3a, G3b and G4 the line came back empty.
- The range check `--scope compare --base-ref 98c37938a` is also PARTIAL: 249 files and 1,044 symbols, including the foreign working tree. The new WasBas files are not mapped yet, because the index is older than they are. The affected flows it lists are Beyond's `applyDelta`.

**Reviews** (on the replay tree, identical code):
- The reader-agent reviewed batches 1+2, 3+4, 5+6 and 8. The security-agent reviewed A3 and F1.
- Nothing Critical. Security found nothing above Low.
- Fixed in `c92a09838` (13 files, equal to replay `e6e3bd287`):
  1. texture decode up to 4096 per side (2D images keep 2048);
  2. `light.shadow.map` disposed on FreeEntity, ClearWorld and at run end;
  3. voices disconnect their gain and panner nodes;
  4. FreeEntity frees a loaded model's textures unless they are still in use, and model textures count against the 1,024 cap;
  5. `checkGltf` refuses embedded images over 4096 per side (error 53);
  6. a non-finite animate speed raises error 5 in JS and in the Go model;
  7. `node-host` reports a `trap` on `setupError` before `createHost`;
  8. `answerAsset` rejects backslashes and empty, `.` or `..` segments;
  9. a script that times out keeps its tag and is marked failed, so a retry cannot run it twice.
- Accepted without change:
  - the asset allow-list accepts Windows device stems (latent, gallery only);
  - an aborted demo copy leaves a folder behind (same as the open P2 minor);
  - no runtime SRI (an opaque-origin sandbox would need CORS; the hashes are a build-time pin);
  - `script-src blob:` (CSP from before P6);
  - the upload route does not enforce the asset caps (no new capability);
  - the 16 MiB asset route cap (from P3; the decode bomb is closed by fix 5);
  - primitive geometries stay cached across runs (as the C2 text says);
  - `Material.ApplyTo` applies the whole material, including no texture.
- Known gap: `scripts/wasbas-manual/shot.html` wraps `decodeImage` without the new size argument. It affects only manual screenshots of textures over 2048 px.

**Final checks on main** (`c92a09838`):
- `go test ./internal/wasbas/...`: 29 packages ok.
- `npm run test:wasbas`: 464 cases, 2,866 runs, 30 demos, plus g3d unit 14, runner 31, runtime 52 and editor 25 checks.
- `internal/server -run wasbas`: 19 PASS. `TestWasBasG3dBrowser` and `TestWasBasAppBrowser` PASS with `AURAGO_RUN_BROWSER_SMOKE=1`.
- Handbook `--check`: up to date. Manual tests TestCoverage, TestExamples, TestFresh and TestHashPin PASS.
- `ui`, `internal/desktop`, `internal/tools` and `internal/agent -run wasbas`: ok.
- Coordinator browser smoke in the pane (IDE profile, WebGL2): the lit-cube program, cascade, orrery and Neon City run without errors.

**Open:**
- push (needs the user's yes);
- deploy and the user's acceptance in the real IDE;
- the P5b sprite row k (60 Hz Chrome).
