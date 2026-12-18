# WasBas compiler and runtime

## Purpose

Compile BASIC projects to validated WebAssembly with a scalar interpreter as the reference for program behavior.

## Ownership

- `compiler` orchestrates checking, lowering, optimization, resume lowering, code generation and validation. `service` adapts results for the server. `cmd/wasbas-dev` owns the local CLI.
- `analysis`, `ir` and `opt` own facts, verifiers and transformation passes. `codegen` selects WebAssembly instructions. `wasm` owns binary encoding, decoding and validation. `interp` executes scalar IR and `rtlib` builds runtime helpers.
- `examples` and `testdata` own the gallery, reference programs and goldens. Keep the 50 gallery IDs and order aligned with metadata and the IDE categories. GUI examples use the designer's checksummed source format and the `gui` tag. Test headless termination and the live forms in Chrome. See `documentation/wasbas.md` for CLI flags, profiles, runtime behavior and benchmarks.

## Local Contracts

- The offline gallery embeds `examples/gallery.zip`. Edit the example sources and media, then run `go generate ./internal/wasbas/examples` and commit the regenerated archive alongside those changes. Keep the BASIC files, metadata and assets byte-identical to their source files. Exclude test expectations.

- Keep the 265 earlier imports fixed. `host.Services` defines `wb_host` from index 265. Align builtins, the interpreter, `runtime/host.js`, F1 and Node checks. Never record prompts, service arguments or results in command logs.
- The worker serializes verified L1 only. Bump the image version on incompatible IR changes and check both decode and execution through `../wbapp`. The ten application demos in `../server/wasbas_apps/` have separate IDs from the 50 compiler examples. `backend` belongs to `../wbapp` and is valid manifest metadata. Test both profiles with `TestWasBasApplicationProjects`.

- Keep L0 executable before optimization and L1/L2 independently verifiable. Preserve checked errors, evaluation order, UTF-16 semantics, statement locations and Debug/IDE fuel and resume behavior.
- Lower verifies L0 and Resume verifies L2 before returning. Report IR failures as WB9002 with the producing stage. Keep the optimizer's pass checks and validate the encoded Wasm. Reuse reverse postorder only while the graph is unchanged.
- Optimize array traversals only for proven, independent Release loops. Keep scalar tails in bounds and preserve live counters. Use fixed-width SIMD only in function bodies with local vector registers. Keep signatures, storage and the runtime ABI scalar. The server requires an explicit client capability. The CLI can opt out with `--passes default,-simd`.
- Treat offline call profiles as profitability hints for the matching project. Preserve recursion, exception, fuel and caller growth limits. Keep profiling local and opt-in.
- Keep compiler options, the CLI pass table, the server build route, `wasbas-run.js` and documentation consistent. Validate every generated module.
- `SIMDActive()` reports emitted vector code. Export the immutable `wb_simd` marker only for a queried, vectorized module. Keep the PULSE 128 kernel eligible across inlining and resume lowering. Its audio comes from two CC0 edits of yd's Galactic Temple, sourced from the Minigolf music pack.
- `prelude/sprites.bas` compiles on demand for `Sprite2D` and `SpritePath`. Keep motion driven by explicit seconds and collisions in world space using the active frame's live opaque pixels. Use the same top-left to bottom-right split as `DrawSpriteQuad` on both renderers. Preserve the existing `DrawSprite` ABI. Keep `wb_gfx` rows 241–244 aligned with the interpreter and both JS hosts. Check `type_sprite2d`, `type_spriteedges` and gallery entries 38–40.
- Keep host indexes 202–240 append-only and aligned with phase 7 builtins, the interpreter and the JS runtime. `wb_data` is pure. Match JSON Pointer escaping, sorted keys, bounded XML element paths, no DTDs or entity expansion, and URL component encoding. `wb_net` returns handle 0 offline. Never send live traffic or record document and transport arguments in the reference machine. Run the `data_web_documents` conformance case, the gallery and the generated handbook examples.
- Keep GUI imports 198–201 in `wb_gui` synchronized with the phase 7 builtins, host, interpreter and `ui/js/wasbas/runtime/gui.js`. GuiAdd and GuiSet report error 5 on invalid controls. GuiGet and GuiEvent return strings. The form Theme defaults to VB6. Match the fixed case-insensitive palette list in gui.js, return the canonical name and reject unknown themes with error 5. Headless runs return the first form's Close event on polling so generated loops terminate. Check the manual examples and both host implementations.
- `interp/gui.go` and `runtime/gui.js` use the last declared Form as Parent for subsequent controls, regardless of activation. Names are unique per run. Keep the 128-control limit per form and a single graphics surface per program. There is no separate window count cap. Scope option groups to their parent and mirror Visible and Active in the reference machine. Verify `TestGUIWindowOwnership` and the Node host.
- Music and speech use phase 7 rows 245–264. Keep synth names, bounds and sound handles aligned across Go, Node and the browser. Headless loaders check asset paths and existence without decoding. Use zero for inactive playback, −1 for inactive MOD positions and an empty voice list. Keep speech text and voice names out of command logs. Check `TestStudio`, gallery entries 41–45, `npm run test:wasbas` and the sound chapter and reference in the rebuilt handbook.
- Keep live audio rows 194–196 and the SIMD query at 197 aligned across the builtin table, host registry, interpreter and browser. Headless output and microphone levels are 0 and −1. Maintain the handbook chapter, alphabetical entries and generated HTML/PDF with `npm run build:wasbas-manual`.

- The AI rows 336–347 (`FirstAI` in `host/registry_ai.go`, Phase 7) stay aligned with `builtins/ai.go` (the readiness builtins `AiWait`, `AiReady`, `AiProgress` and `AiContext`), `interp/ai.go`, `runtime/ai.js` and `runtime/ai-worker.js`. The prelude module `ai` (`prelude/ai.bas`) is included when a program names one of its names. For module `ai` only, a Name that a user file declares itself does not count as a mention (`sema/prelude.go` `mentions`), so a program's own `Dim job` does not pull the module in. Go and Node have no engine. A conformance case with a `NAME.ai.json` sidecar supplies scripted answers (`conformance/aiscript.go`), and without a sidecar every job is unavailable (error 92). The engine worker restarts after an abort: it keeps the wasm and the model bytes it loaded, fails the running job with error 93 and the reason `engine restarted`, and then reloads. Every new name needs a reference entry and an F1 topic in `internal/wasbas/reference`, and `TestCoverage` checks them.

## Work Guidance

- Add differential tests for the optimized path, the disabled path and boundary cases. Inspect changes to printed IR before refreshing selected goldens with `go test ./internal/wasbas/lower -run TestIRGoldens -update`.
- Measure representative Release modules with identical inputs and check their output before reporting timing or size. Record the engine and workload. Keep timing thresholds out of correctness tests.

## Verification

- `TestEmbeddedGalleryMatchesSources` verifies every source path and payload and rejects missing or extra entries. `TestDemos` exercises the gallery.

- `go test ./internal/wasbas/... ./cmd/wasbas-dev` and `npm run test:wasbas` cover compiler, interpreter, runtime, gallery and Wasm execution.
- `npm run bench:wasbas -- --go --runs 5` checks benchmark outputs and reports execution times and compiler throughput.
- Use `BenchmarkBuildIDE10k`, `BenchmarkCompilerAdmission`, `BenchmarkCompilerStages` and `BenchmarkWasBasService` with `-benchmem` to separate admission, pipeline work and JSON encoding. Compare stage output with the public compiler on both gen10k and PULSE.
- `TestPulseRelease` checks both builds of the real gallery project. Run `node scripts/wasbas/bench-pulse.mjs` to compare its field calculation with scalar Wasm and a Float32 JavaScript loop. Run `npm run test:wasbas-manual` after rebuilding the handbook.
- For browser or service changes run `go test ./internal/server ./ui -run WasBas` with `AURAGO_RUN_BROWSER_SMOKE=1` and Chrome.
- Gallery entry 46, Phase Rift, loads self-contained skies, the Starling mesh and the 96-second Periapsis MOD. See `../../scripts/AGENTS.md` for regeneration. Check both phases, all three camera projections and the moving title model in Chrome. The interpreter checks commands only and cannot catch obscured controls, invalid normals or audio clipping.
- Gallery entry 47, `c64`, runs its own 6510, Mini BASIC and Night Flight. F8 boots Aura BASIC and KERNAL, F6 cold-boots their public diagnostic PRG, F4 returns to the monitor. F5 belongs to the IDE. Regenerate `examples/c64/openrom.bas` from `c64rom/` before packing the gallery. Keep private ROMs and PRGs out of the gallery and ZIP. Run `python internal/wasbas/c64rom/diagnose.py`, `TestDemos/all/c64` and `TestWasBasC64Browser` for CPU, ROM, display, audio and break coverage.
- Gallery entry 48, `raycores`, renders every frame with one `Parallel For`. Its recorded frame must not depend on `CpuCount()` or on measured times: the first frame is a coarse preview, and the HUD prints `--` while the clock is virtual.
- Gallery entry 49, `mirrors` (Hall of Mirrors), runs the camera or, without one, a procedural scene through six pixel effects. Without a clock it switches to 160 x 120 effects (`UseRes`), so the recorded frames stay within the step budget. Its camera chip and the `C` key are the only camera calls; the test never sees a device.
- Gallery entry 50, `aiadventure` (Text Adventure with AI Parser), keeps its `Tool Sub` names, parameters, descriptions and `When` words as the probe's tuned sets (`parser.bas`; only `Go` takes a String and `Look` requires its target). Each scene passes three tools to `StartUnderstand`, and every Tool Sub checks nouns in both languages. The test has no model, so the 92 path (banner, classic parser) is what `expect.*` records; keep it a complete game. The transcript lines `> part | verb, ai or none | actions` (prefix `dry` after `/lens`) feed the later measurement.
- A thread is another instance of the same module with its own heap; values travel as copies. Keep the scheduler in `prelude/threads.bas` (procedures `__Thr…`; the `__Par…` names are intrinsics), the `wb_par` rows 307–314, `interp/par.go` and `runtime/par.js` in step. The `thread_*` and `parallel_*` conformance cases must print the same on every level and in Node, with one core and with many. Design: `../../docs/superpowers/specs/2026-12-18-wasbas-threads-design.md`.
- Microphone, camera, pixel and polygon rows 315–335 (`FirstMedia` 315 in `host/registry_media.go`) stay in step with `builtins/media.go` (Phase 7), `interp/devices.go`, `host/media_devices.go`, `prelude/media.bas` (procedures `ImagePixels`, `SetImagePixels`, `Polygon`, `FillPolygon`, `MicSamples`, `SoundSamples`, lowered through the `__Media…` intrinsics), `runtime/mic.js`, `cam.js`, `gfx2d.js` and the parent shell `ui/js/desktop/apps/wasbas/wasbas-devices.js`. Blobs follow the layouts in `host/blob.go`. The microphone and camera rows never reach the command log. Check `TestCoverage` against the reference entries and the F1 topic `devices`, and rebuild the handbook with `npm run build:wasbas-manual`.

## Child DOX Index

- [c64rom/AGENTS.md](c64rom/AGENTS.md) owns the replacement firmware, reference tests and ROM build.
