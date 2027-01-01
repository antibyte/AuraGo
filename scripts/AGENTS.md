# Repository scripts

## Purpose

Developer builds, asset generation, checks, local start/stop, service installation and release entrypoints.

## Ownership

This folder owns the maintained helpers and the `start.*`, `kill_all.*`, `install_service_linux.sh`, `make_deploy.*` and `make_release.*` entrypoints. Root retains public `install.sh`, `install.ps1`, `update.sh` and `repair-update.sh` URLs. Release security and publication policy remain in root and `../internal/upkeep/AGENTS.md`.

## Local Contracts

- Windows batch builds hash Disk Service pins with the .NET SHA-256 stream API. Keep the loop compatible with older Windows PowerShell hosts. Verify TestWindowsDiskServicePinLoop without running a release.

- `go-test-with-cache.ps1` runs from the repository root with the host's Go cache and temporary directory. Leave both environment and Go configuration in control across checkouts.
- Use `invoke-clean-worktree.ps1` for synchronous Windows checks. It removes its own unchanged detached checkout through Git, including known disposable build outputs, Git-quoted npm paths and the Python bytecode of the sandbox MCP launcher. Verify `TestWindowsCleanWorktreeOutputs`. Preserve unexpected edits, files, links and locked trees for inspection. Never force removal or prune other registrations.
- `node scripts/wasbas/test-effects-browser.mjs` compiles the full 2D and 3D effect catalogues in Release. It also replays both games through pause, loss, restart and victory on the synthetic clock. Use Chrome with WebGL2. Check the 30 coloured presets and 20 colourless distortions on both 2D devices, unchanged pixels on flat input and outside the lens, layer ordering, 30 distinct world effects, a clean following frame, draw order, camera, opacity and occlusion by opaque geometry. Pass `--thumbnails` to refresh all three WebP sheets from WebGL. Use `--distortion-thumbnails` for only the 5 × 4 distortion sheet. Run `node scripts/wasbas/test-runner-unit.mjs` to compare preset order, arguments and preview messages with the BASIC catalogue.
- Build both embedded Rapier versions via `npm run build:wasbas-vendor` and check with `npm run check:wasbas-vendor`. `npm run test:wasbas` exercises both solvers in `wasbas/test-physics.mjs` and the compiled mixed-world fixture. `node scripts/wasbas/test-physics-browser.mjs` opens all four Release players offline and writes desktop, action and portrait captures alongside the HTML in ignored `reports/wasbas-physics/`. Append `Moonhop Starbowl` to check only object attachment.
- `node scripts/wasbas/test-g3d-unit.mjs` runs the bundled Three.js loader and mixer offline. Check independent bones on copies, reverse and one-shot playback, finished poses and resource release. The server's `TestWasBasLibraryBrowser` exercises a packaged Game Maker model in Chrome.

- `generate-acestep-manifest.py` preserves separately reviewed Flash Q4 pins.
  Its offline check matches the audio.cpp revision to the Vulkan Dockerfile.
  The image workflow supplies the signed digest. See `../internal/acestep/AGENTS.md`.
- `test-chess-engine.mjs` (`npm run test:chess-engine`) pins the Stockfish worker bridge: supersede/timeout `stop` and stale-bestmove ordering, worker failure rejection and respawn, new-game reset and disposal.

- `code-studio-template-samples.mjs` starts the project templates of Code Studio and records what the dialog "New project" shows of them: four screenshots and three program outputs. Run it after a change of a template; `TestCodeStudioTemplatePicturesAreUpToDate` compares the fingerprints.
- `wasbas/build-examples.py` packs the offline WasBas gallery into a sorted ZIP with fixed metadata. Normalize CRLF in BASIC sources and metadata to LF and preserve all asset bytes. Regenerate and verify it as described in `../internal/wasbas/AGENTS.md`.
- `wasbas-manual/pdf.mjs` uses the build-only `pdf-lib` dependency to pack the final Chrome print into lossless object streams. Keep tagged PDF output, original images, fonts and text. Use the smaller file, compare navigation and tagging with the print, then verify the delivered PDF before recording its hash in `ui/wasbas-manual/build.json`.
- `wasbas/build-designer-examples.mjs` regenerates the editable Measurements and Media Note projects in `../internal/wasbas/testdata/projects/` from the shared designer generator. Check both with `wasbas-dev check --json <project>` and run the editor unit and component browser tests. Keep device and model starts behind explicit user actions.
- `build-ecalc-catalog.py` stores the sorted catalog YAML with fixed ZIP metadata and compresses the archive with XZ. Regenerate and verify it as described in `../internal/ecalc/AGENTS.md`.
- `build_beyond_art.py` imports the base atlas and delegates `--scenes <rawdir>` to
  `beyond_scenes.py`. Run `python scripts/build_beyond_art.py --check` to validate
  both packs. See `assets/beyond/AGENTS.md` for generation, provenance and budgets.

- `node scripts/vendor-nasscad.mjs --source=<git checkout>` reads the pinned upstream Git blobs. `--patch-existing` applies the same deterministic workspace adapter to the exact current `index.html` recorded in `provenance.json` and updates its adapter and output hashes; it refuses an unexpected entry. `nasscad-openscad-adapter.mjs` packages the engine, fonts, libraries and examples as lazy sibling scripts for the opaque Desktop sandbox. The Desktop monolith embeds the pinned Manifold loader source, which creates a Blob worker without requesting a sibling script outside the ticket grant. Keep `nasscad-email-adapter.mjs` and its frame adapter in the provenance hash. Run `node scripts/vendor-nasscad.mjs --check` and `node scripts/test-nasscad-browser.mjs` from the repository root. `AURAGO_NASSCAD_FOCUS=1 node scripts/test-nasscad-browser.mjs` runs the focused opaque-origin Undo/Redo and narrow-layout checks; run the full fixture after it. The browser fixture simulates an unavailable MEDUSA service, checks that the engine badge resolves before the first CSG operation while the Manifold worker remains lazy, verifies an overlapping-solid subtraction through the bundled Manifold WASM worker, asserts that failed CSG does not add an Undo step, and forbids a sibling Manifold request. Its optional local `opencascade.wasm.data.js` sibling remains a 404; all other unlisted and external asset requests fail the check.

- npm run test:turboflash drives the maintained browser firmware adapters using simulated serial and USB devices. The UI package runs the same protocol fixtures. Physical acceptance belongs to documentation/turboflash.md.
- `python scripts/vendor-espsdr.py --check` verifies the ESPARGOS import and all ten multi-part firmware images. See `documentation/espsdr.md` for the pinned ZIP import. `node --test scripts/test-espsdr.mjs` uses simulated boards, the shared TurboFlash pipeline and the shipped receiver.

- `build-llama-runtime.py` verifies the Unlimited-SVG llama.cpp source pin and builds the versioned runtime with a binary receipt. The Linux Vulkan build uses checksum-pinned Khronos headers with the Bookworm loader and glibc. Native releases package both x86-64 Vulkan ZIPs and bind their checksums into the release binary. The official x86-64 Docker image uses the same Linux build.

- Build `aurago-disk-service` before AuraGo for Linux and Windows. Include it in the signed native manifest and link the exact tag and target SHA-256 pins into `aurago/internal/setup.diskServicePins`. Local deploy builds use adjacent offline assets. Linux source installers use `build-disk-service.sh` to retain digest-named binaries for rollback. Verify `TestDiskSetupBuildPins`. See `../documentation/desktop-disk-management.md`.

- `unkernel/vendor.mjs` builds the pinned guest page and records the build input digest and output hashes. The guest and verification contract belongs to `../internal/unkernel/AGENTS.md`.
- Resolve the repository root from the script location before using project-relative inputs or outputs; invoking an entrypoint from another working directory must not relocate state, locks or artifacts.
- `install-ci-cosign.ps1` stages the pinned Windows/Linux X64 tool through the GitHub releases API. It uses CI runner paths and exposes only size/SHA-256-verified binaries on `GITHUB_PATH`; it never manages signing keys.
- Storymaker model/catalog builders use committed Desktop pet derivatives and image masters offline. Preserve source pets, per-model provenance and the asset contract in ../assets/storymaker/AGENTS.md; publish catalog files atomically and skip unchanged bytes.
- Retained license inputs copied verbatim by vendor generators must be LF-pinned in `.gitattributes`. The Windows runtime CI job checks Storymaker vendor bytes after its clean npm install, before release cross-builds.
- Storymaker's vendor input scan accepts dependency paths outside the checkout when a worktree links `node_modules`; these inputs must retain the same dependency notices as a local install. Verify `node scripts/build-ui-bundles.js --check` without changing vendor bytes.
- `check-web-assets.mjs` allows 1 MB for the XZ-compressed Sculta runtime in Forma Studio, 6 MB for the WasBas demo gallery and 13.5 MB for the remaining first-party embeds, including speech runtimes, the calculator catalog, firmware and design templates. Full UI embedding stays forbidden; recovery assets stay below 1 MB and stripped binaries at or below 225 MB (225,000,000 bytes). Security Gates checks embeds before the Go test suite, and release CI checks them before cross-building.
- Sibling helpers are relative to this folder; `deploy/`, `bin/`, `.env` and source inputs remain relative to the repository root.
- Layerling uses `layerling/export.mjs` for both the vendor build and the standalone source archive. Ship both font licenses, the liblouis translator and tables, and the original guide and font inputs. Keep the two source parts individually below 100 MiB and verify the combined ZIP hash. Verify the rebuilt help links with `node scripts/test-layerling-vendor.mjs`. The Layerling contract generator keeps nested schemas compact with one-space indentation. Keep the embedded resource limit stable and verify the generated schemas with the Layerling and training exporter tests.
- Source paths may change; release asset names and installed config/notice paths stay stable. The English third-party notices come from `../licences/`.
- `build-modern-web-guidance.py --archive <zip>` imports only the SHA-256-pinned upstream distribution into the tools-owned XZ-compressed skill ZIP; `--check` validates its manifest, adapter and index offline. No upstream executable is run. Corpus and startup contracts: `../internal/tools/bundled_agent_skills/AGENTS.md`.
- `build-forma.py --npm-archive <tgz>` imports the reviewed Sculta WASM after validating the npm and binary SHA-256 pins. `--check` verifies the embed offline. Source pin and upgrade instructions are in `../licences/THIRD_PARTY_NOTICES.md`.
- Keep the Bluetooth kit synchronized into root installers/updater and `scripts/install_service_linux.sh` through `sync-bluetooth-kit.sh`.

## Work Guidance

Use the existing helper for each job. Check release scripts with harmless fixtures and syntax parsing; publication and real service/process operations are not verification steps.

## Verification

- Check `go env GOCACHE GOTMPDIR` before and after a focused wrapper run. Test worktree cleanup in a small local Git fixture with a successful command, a failed command and unexpected ignored and untracked files.
- `wasbas/build-native.py` reproduces the checked-in WebView hosts independently of ordinary builds and releases. Keep SDK pins and the `--check` procedure in `../internal/wbapp/native/AGENTS.md`.
- For handbook changes run `npm run test:wasbas-manual`, `npm run build:wasbas-manual`, `npm run build:wasbas-manual -- --check` and `go test ./internal/wasbas/manual -run 'TestFresh|TestCoverage'`. The partial build modes leave the PDF untouched.

- `make_release.ps1` builds six CGO-free WasBas servers before the AuraGo binaries. Pin each SHA-256 inside AuraGo, list each binary in the required assets and signed checksums, and upload all six with the same tag. Never publish from a test build.
- WasBas sprite fixtures compare deterministic graphics logs in all build profiles. Keep each gallery `expect.log` tracked alongside its `expect.json` even where Git ignores logs. Regenerate only named fixtures with `go test ./internal/wasbas/examples -run '^TestDemos$/^all$/^koigarden$' -count=1 -update` after checking the rendering.
- `npm run test:wasbas` compares Release, scalar and disabled optimizations against the L0 interpreter in addition to the conformance and gallery runs. Keep the runner capability tests in `wasbas/test-runner-unit.mjs`, which also runs the cancellation checks in `wasbas/test-build-lifecycle.mjs`. Compiler contracts and benchmark commands live in `../internal/wasbas/AGENTS.md`.
- `wasbas/bench-gallery-browser.mjs` requires Chrome and the browser sidecar's Playwright Core or `AURAGO_PLAYWRIGHT`. Keep the actual runner, graphics devices, GUI canvas and offline project assets. Write measurement JSON to ignored `reports/`. Keep GPU readback outside both CPU samples and frame timings.
- `node scripts/wasbas/test-desktop-projects.mjs` checks project I/O, explicit preview names, asset import failures, file collisions, export limits and read-only folder actions. Verify the Desktop handlers with `TestWasBasProjectLibraryBrowser` and `TestWasBasLibraryBrowser`.
- Load `gui.js`, `data.js` and `net.js` after storage in the WasBas Node host. Keep property defaults, form theme names, invalid-theme errors and the headless close event aligned with the interpreter. Verify the frozen module list, window ownership, independent radio groups and per-form limits in `node scripts/wasbas/test-runtime-unit.mjs`. Test offline networking and bounded document parsing through `data_web_documents` without fetching external resources. Use `node scripts/wasbas/test-editor-unit.mjs` for multi-form round trips and event generation.
- `wasbas/test-live-audio.mjs` uses simulated media devices from the runner unit suite. Keep microphone tests independent of hardware and permissions. `node scripts/wasbas/bench-pulse.mjs` compiles the gallery's own engine twice and validates every measurement against the JavaScript checksum.
- `build-wasbas-vendor.mjs` also vendors the pinned Cactus 4.2.2 engine for the AI models: `cactus.js`, `cactus.wasm` and `cactus-LICENSE.txt` in `ui/js/vendor/wasbas/`. It checks their size and SHA-256 against the pinned download record and lists them in `manifest.json`. Keep the pins in step with `internal/wasbas/models` and check them with `npm run check:wasbas-vendor`.
- The Cactus pins are the `CACTUS` constant of `build-wasbas-vendor.mjs`: version 4.2.2, the Cactus-Compute/cactus revision, and the size and SHA-256 of `cactus.js` and `cactus.wasm`. The model pins are in `internal/wasbas/models/catalog.go`. `wasbas-models.js` repeats the catalogue between its `MODELS-BEGIN` and `MODELS-END` markers, and `internal/wasbas/models/mirror_test.go` checks that copy. Change them together.
- `wasbas/ai-reference.mjs` (`npm run test:wasbas-ai`) is the opt-in real-model check. It runs the Cactus engine as WebAssembly in Node under `--permission` and compares the needle3 anchors and the `en5` (whistle) and `synth` (mirage) keys with `internal/wasbas/testdata/ai/reference.json`. `--write` stores the anchors on the first run. It needs `WASBAS_AI_MODELS` and is not part of `npm run test:wasbas`.
- Four offline unit scripts run in `npm run test:wasbas` through `scripts/test-wasbas.mjs`. Each also runs alone with `node`:
  - `wasbas/test-models-unit.mjs` proves the parent model source and model line of `wasbas-models.js`: required models in catalogue order, questions in order, decline and consent per attempt, checksum failures, session reuse and stop. It uses a fake api, fetch and subtle.
  - `wasbas/test-models-export-unit.mjs` proves the modes `embed`, `remote` and host with a backend on a dummy catalogue: the bounded read, the cache and its poisoned-hit rule, the `no_cache` note, the session bound, and stop aborting every read.
  - `wasbas/test-ai-unit.mjs` proves `ai.js` (states, queue, reasons, per-model failure, bad input) and `createEngine` in `ai-worker.js` with a fake Cactus (restarts, the three-abort stop, transcribe and describe calls).
  - `wasbas/test-media-unit.mjs` proves the blob layouts, the 16 kHz WAV reader, the sound samples and the shared `downscale` vectors of `internal/wasbas/testdata/media/vectors.json`.
- `build-wasbas-vendor.mjs` bundles wllama and its WASM plus the dedicated GGUF download worker from `ui/js/wasbas/gguf-download.js`. Keep the checked worker bootstrap for file exports, WASM size and hash, license texts and package pins aligned. Verify both local HTML and IDE runs, including cancellation and CPU fallback. Never put GGUF weights in the vendor tree.
- `wasbas/gguf-webgpu.mjs` adapts only the private WebGPU worker. Review the pinned `wllama_js` section and its queue, buffer and encoder calls before updating wllama. Keep bind groups identity-checked, flush uniform writes before submission and use early readback only for a matching isolated copy and map. Verify `node scripts/wasbas/test-ai-unit.mjs` and compare First Light with the same model, prompts and seed. Report decode tokens per second separately from first-text latency and streaming gaps.
- `wasbas/gguf-blocks.mjs` checks `ui/js/wasbas/gguf-blocks.json` against the exact local file in `WASBAS_GGUF_TEST_MODEL`. Use `--write` to regenerate the block hashes after verifying the full download pin. Rebuild with `npm run build:wasbas-vendor` and check with `npm run check:wasbas-vendor`. `wasbas/test-ai-unit.mjs` loads `wasbas/test-gguf.mjs` for offline worker and session tests.
- `build-wasbas-vendor.mjs` embeds the tracked libopenmpt engine and Tracker ABI, includes the reviewed Bfxr DSP and writes `LICENSES.txt` for 3D and music exports. Verify with `npm run check:wasbas-vendor`. Recreate Night Train and Copper Bars with `node scripts/wasbas/make-music.mjs`. `test-studio.mjs` checks the real decoders, MIDI timing and local speech lifecycle offline as part of `npm run test:wasbas`.
- Regenerate the original Phase Rift assets with `node scripts/wasbas/make-phaserift-art.mjs` (Chrome and the browser sidecar's Playwright Core or `AURAGO_PLAYWRIGHT`) and `node scripts/wasbas/make-phaserift-music.mjs`. Only the generated GLBs and MOD ship with the example. Check playback with `node scripts/wasbas/test-studio.mjs`.

- `test-kicad-export.py` checks fixed CLI arguments, missing/escaping libraries and
  result manifests offline; `--image` runs both real exports plus the read-only
  probe in an isolated container. Both architectures gate image publication.

- Everyday Desktop controls: `test-ui-regressions.mjs` runs the focused `test-desktop-{window-layouts,window-previews,search,start-search,settings-runtime,file-association-writes,notifications,accessibility,file-history,file-producers,quick-settings,clock-calendar,media-session,custom-wallpaper,workspace-settings,workspaces,session-actions,session-adapters,window-overview-runtime}.mjs` scripts. Each can also run directly with Node. Keep receipt, partial completion, redo invalidation during a batch, session clear, revision-conflict, logout save/cancel and guarded preview close tests alongside actual browser flows. `ui/desktop_window_overview_browser_test.go` covers grouped pins, workspace scope, minimized windows and shared snap selection. Browser acceptance needs the central opt-in; rebuild/check `scripts/build-ui-bundles.js` after shell/module changes.

- Voxel Territory uses `build-voxel-territory.mjs` to bundle the game and worker
  with esbuild and verify checked-in outputs with `--check`.
  `voxel-territory-version.mjs` derives the shared rules version from the bundled
  match and wire schema. Repack `../voxel-territory-server` before online tests.
  `build-voxel-territory-physics.mjs` verifies the embedded WebAssembly module,
  exports, empty import list and source digest on both paths. After editing
  `voxel-territory-physics.rs` or the shared `voxel-territory-motion.rs`, run
  `node scripts/build-voxel-territory-physics.mjs --compile-physics` from the root
  with Rust 1.96.0 and the `wasm32-unknown-unknown` target, then re-bundle.
  The normal build needs no Rust installation. Hash the portrait and two print atlases
  and the figure kit and embed all four in the offline preview. Verify the 507
  outputs against `assets/voxel-territory/soundtrack.json`. Check the five WAV
  firearm masters, both factions' weapon assignments and CC0 fallback on decode
  failure. Verify five distinct collapse WAVs and two full playback cycles,
  including the boundary between shuffles. Check the 455 active
  ElevenLabs masters, eight original CC0 effects, two rendered outdoor blast mixes
  and seven supplied mono clips for four hand grenade blasts, landing, launcher
  and smoke. Check immediate normal-speed grenade playback, all
  four takes per shuffle and no repeats across cycles. Test both landing surfaces
  separately from the three-second fuse and the mortar report.
  Exercise one dry click per pull, both factions' 28 promotions and the
  rank reset in the feedback checks. Check both new clips in Chrome.
  Verify two full five-take cycles for personal bullet hits and for each
  team's closing calls. Check helmet and near-miss sounds separately. Verify
  six distinct slots each for wood, metal and stone at full gain to 2.5 m,
  five slots for other materials and head passes, rotation across shuffles,
  ten-metre attenuation, cracked and shattered glass, nearby fire beds and
  interception before a near miss. Exercise
  sprinting through the cathedral during a display stall, angled approaches
  to its nearby tower and climbs on all seven maps.
  `test-voxel-territory-input.mjs` compares batched and individual steps
  during a sprint reversal, including cursor jumps, intentional fast turns,
  out-of-order input, pause and releases during a display stall. It also checks
  human and bot shoves at window openings, blocked bays and tower rails.
  The fieldwork suite checks unarmed flyovers, blast fragments against
  surviving cover and replay of their cuts.
  Check joint trunk and crown rebound in the collapse suite. Presentation
  tests cover weather volumes in both draw paths and medic gain at the
  patient's side and at the edge of earshot. Check the private empty-slot
  tone and the end of the result call before the anthem in both spectator
  views and regular play. Exercise gate and stone piles after an earlier
  crater, both live and during replay, in the collapse suite.
  `test-voxel-territory-grenades.mjs` covers mission stock, selective throws,
  warning relay, bot evasion, wagon sabotage and non-objective charges.
  `test-voxel-territory-bullets.mjs` checks shot direction, collision, localized
  hit reactions, repeated casualty flinches and the return to steady aim.
  In the presentation checks, exercise dense smoke slowdown and recovery,
  spent mesh ranges, repeated cuts and the airstrike gain and light tail.
  Check two five-take shuffles per heavy weapon, close and distant gain,
  mortar ignition after the tube slide, and all five reloads with fast
  timing and interrupted phases.
  Verify cloud position, elapsed playback and
  teardown separately from MG overheating.
  Embed actual film, tunnel, warning and radio durations for cue timing.
  Check independent four-voice warning cycles and protection of the longest shout.
  Verify three team-only airstrike lines per language and four takes for
  standard tactical calls. Only accepted flight requests trigger a call. Verify
  twenty-five radio asides, seven travel remarks and six tunnel combat lines per language. Preserve
  mono Opus for 24 wounded voices, two burn cries, three fall cries and ten efforts.
  Check gunner approach and target changes, concurrent airstrike falls,
  foliage sightlines, veteran fuel and damage, and wet versus sheltered steps.
  Use Vorbis elsewhere, including ten medic lines per language. Embed the
  four active audio credits. Exercise overlapping radio calls, gain recovery,
  caption timing, team changes, winner selection, panning,
  repair loops, hit and collapse priority, interruption, distant layer rotation,
  shot levels by distance, track effects and delayed decoding in the presentation
  suite. Include failed decodes, competing wounded voices, personal pressure
  hits, pack throws and debris from intact ceilings. Check tunnel defense,
  sight loss and route resumption in both galleries and both mountain bores.
  Exercise alternating speech, physical actions, vehicle loops and cleanup.
  Check all five briefing shots per map, the class film's twelve shots and
  localized cues, all ten narrations per language, both edits of the same
  stereo march, independent projector loop, mono film mix
  and transition to live play. Test both ends of each raised walkway,
  plank continuity, pavement damage, intact rails and replay after collapse.
  Check the rendered window openings on every site and the medic's
  posture, gaze, hand reach and return to idle.
  The offline
  `test-voxel-territory-retention.mjs` checks the camera, supported and airborne respawn poses,
  empty bags, landed debris, both uniform markers, stacked medic badges
  and shared compass signals at the 50% threshold, through recovery,
  radio delivery, smoke, respawn and
  spectator changes. `test-voxel-territory-bullets.mjs` bounds walking
  and sprint camera motion and checks suppression during aid and flight. Test
  close-range exposure, smoke, elevation, ordinary spotting and bot fire
  discipline with handheld and mounted guns in the specialist suite. Exercise
  blocked walkers, severed ladders, tactical plants and charge reserves in
  `test-voxel-territory-groups.mjs`.
  `test-voxel-territory.mjs` accepts a positive integer of rounds per map
  and runs `test-voxel-territory-audit.mjs` for physical objective access, return
  ranks, local route changes, facade budgets, replay and worker delivery. Set
  `AURAGO_VT_BENCH=1` for diagnostic 32-actor tick, snapshot and collapse times.
  The second argument is the optional team size. Keep the eight-per-side baseline independent
  of the 16-per-side menu default. Pass 16 for 32-actor self-play. Check each
  briefing flight for clearance, loop continuity and reduced motion.
  `test-voxel-territory-engagements.mjs` checks medic hit volumes, scoped aim,
  reaction time and shot spread against a human and a watched bot at all
  three difficulties, burst accuracy, target loss, ladder separation above tunnels, running
  past ladders and free aim on the rungs. The specialist suite checks each
  map's ladder approaches and landings for position and heading jumps.
  `test-voxel-territory-feedback.mjs` checks stance changes, recoil and recovery,
  charge use, repairs, capture rates, first aid, repeated and reduced-motion hit
  markers, friendly-fire warnings, soldier batching,
  world-space and transformed effect instances and draw-list retirement.
  `test-voxel-territory-stations.mjs` checks emplacements, heat and repair
  clocks, landing patches, localized map and campaign titles, timed film
  cues and localized radio and dialogue in all sixteen desktop languages.
  `test-voxel-territory-fieldwork.mjs` checks medic approach, exclusive treatment and handover, timed class actions, round
  limits, the moving aircraft and drops, warning radius and friendly evacuation through the
  last overlapping strike, pressure travel, the 30 m damaged-wall
  boundary, overlapping waves, replay, glass and crater depth.
  `test-voxel-territory-physics.mjs` verifies JavaScript parity, load transfer,
  upper-storey failure and replay, impact timing, continuous contacts,
  signed bends and articulated falls with secondary impulses and edge release.
  It runs `test-voxel-territory-landings.mjs` for partial walkway support
  and the Hafenfeuer window jump in the simulation and online predictor,
  `test-voxel-territory-joints.mjs` for rendered hinge axes and bend
  direction, twist and neck limits, crater contacts, recovery and replay across frame rates, and
  `test-voxel-territory-voxels.mjs` for material failure, settling floor and
  roof cracks on short bearings, thin props, shelter,
  pressure, recovery and casualty slides. Use `--bench-physics` for paired
  CPU timings outside the pass/fail checks.
  `test-voxel-territory-integrity.mjs` covers partial bearings, contact
  release, damage order, post contests and incremental route parity on
  all maps. `test-voxel-territory-rendering.mjs` checks WebGPU print filtering,
  mip reuse and disposal, quality-dependent glow bindings and odd-sized
  target disposal, jet bounds, pooled fire fuel and fade, transparent draws
  and re-entry, independent camera and sun culling, skipped shadow uploads,
  weather coverage after turns, zoom and roof changes,
  occluder exclusion for cutouts, transform invalidation, vertex ranges,
  dark weapon finishes, clear optic apertures, packed material IDs, bevel spans
  and intact print UVs, grain continuity
  after cuts, exposed metal faces, blade and blood tags and asynchronous profile cleanup.
  `test-voxel-territory-fixtures.mjs` checks street and tunnel light coverage
  in every cell before and after damage on all seven maps, shot and blast damage,
  floor and building outages, cold lens hits, relighting, glass sound rotation,
  receiver gain at interaction distance,
  the four-metre command post cutoff and cancellation. Check three-metre
  radio range across floors, all three regional mono loops, shot and support
  loss, late decode and replay. The crawl suite checks that overlapping
  casualties remain at rest while adjacent and separate-storey actors can move.
  The casualty suite checks hit selection, ground clearance, planted feet,
  raised torso hit volumes and replay of the three additional wound falls.
  Run these checks before the presentation suite and match workers.
  The offline suite also runs `test-voxel-territory-presentation.mjs`, `test-voxel-territory-rules.mjs`,
  `test-voxel-territory-specialists.mjs`, `test-voxel-territory-teamplay.mjs` and
  `test-voxel-territory-frostpass.mjs` once before the match workers for presentation,
  class actions, formats, casualty clocks, free flight, spectator switching, bot
  interpolation, equipment decisions, heat, material loss, team visibility,
  steady arrivals, bot ladder exits, moving cover and smoke lifetime and rendering.
  Presentation checks use the assembled town batches to verify roof support and
  release, wall pins and grounded scenery outside the damage grid on every map.
  Check free flight against rendered Frostpass peaks, both bores, cliff sliding,
  excavated slopes and streets. Buildings remain traversable by the camera.
  Teamplay checks include pacing, expiring team warnings and a four-bot
  escape from a deep crater with a blocked front route. Mirror the room,
  stagger the decisions and verify the exit, final goal and shared costs.
  The Frostpass checks walk the saddle and inner depot stair in both directions,
  including bot routes and the broken ladder. Verify both defensive spawns,
  balcony identification on emergence and retreat at both portals, side
  door access and timed closure, five armour ricochets and the five mine
  hits needed to stop a fresh tank. Station checks cover the second soldier
  star and smoke during the mounted gun cooldown. The retention checks compare
  visible casualty groups and compass signals at the 10 m boundary.
  Supply tests cover craters, narrow undercuts, relocation and loss of the
  entire station, including depletion, refills and launcher-only play.
  Check drum chains, staged crate openings, soot persistence and row replay,
  partial 2D and 3D uploads, debris trajectories across frame rates, volumetric
  fire and the recovery of bot sight after a blast. Verify overlapping local
  flashes, airstrike bounce and reduced motion, distant reports, the 45 m
  hearing boundary, repeated impacts, listener changes and tunnel entry and exit.
  Check planted feet, step sounds, changes of direction, slope travel and
  landings on the rendered joints in the presentation suite. Sample all four
  rises from both back and front, including a held frame and interrupted
  help gestures. Compare fast and gradual hand releases, glove clearance
  and both forward and rearward prone
  signals on each side relative to the fallen torso. Keep dead and
  reduced-motion poses still. Check the room layouts,
  frames and event-driven flashes in both camera views there as well. Cover
  the grouped scout rifle, pistol swaps, lens order and a missing barrel. Verify
  both renderers' light volume updates and disposal, GPU cancellation, changed index
  uploads, legacy preset migration and display-limited quality there. Check
  classic quality under pressure and recovery, cold and warm Automatic with
  rays off, fixed RT4 across preset switches, scene priorities, history resets,
  on-demand shader compilation, reuse, timeouts and cancellation in the
  presentation suite.
  Check depth reconstruction and
  millimetre separation under both camera projections. Check both exterior ladder orientations
  for players and bots in the specialist suite. Check both directions through
  wells and stairs, including physical sight separation between floors.
  Compare the rendered tunnel cuts with simulation rays on both sites.
  Check floor and ceiling depth, soot isolation and the exposed wall base.
  The presentation suite runs `test-voxel-territory-instruments.mjs` for face states,
  heading, contact expiry, friendly airstrike rings and spectator filtering,
  local tunnel dialogue and occasional radio traffic.
  `test-voxel-territory-casualties.mjs` checks stolen outfits for both teams,
  stacked poses, pinned gestures, free and supported limbs over a ledge at
  three frame rates, reduced motion, bounded late-view replays, distant
  terrain edits and support loss.
  It runs `test-voxel-territory-collapse.mjs` to compare
  damaged supports, window edges and rubble with scene rays, player footing,
  bot paths, crouched cover and replay after a graphics change. Check
  footing at partial cuts, full drops and tower landings during idle and work.
  Check isolated floor sections, gate post and beam failures, both leaf poses
  and full structural failures across all maps. Cover lost attachment meshes,
  crush damage to humans and bots, escapes and intervening floors.
  Verify falling trees, supported fire, structural audio and first-person projectile
  visibility in the same suite. Check repeated hill impacts, walkable exits,
  terrain replay, crater depth against scene and simulation rays, severed exterior
  ladders and cancelled climbs there. Exercise jumps onto parapets and
  through window openings with player input in the specialist suite.
  Count matches with a living bot crossing each tunnel in the long run.
  Test paired movement across damaged paving, replanning at a broken stop,
  sentry posture and release after sight loss or orders. Check that ducking
  preserves a crate stop and destroying the crate releases it.
  Teamplay runs `test-voxel-territory-groups.mjs` for roster sizes, decision
  slots, group handoff, route choice and stale goals. Presentation runs
  `test-voxel-territory-scars.mjs` for cut replay and mark support on
  solid faces and moving gates. It also runs `test-voxel-territory-contact.mjs`
  for track motion, vehicle detours, mill and crowd contact and rendered
  climbing contacts. Compare first-person and world grips through both
  well descents, including the turn, a pause and mouse input.
  `test-voxel-territory-crawl.mjs` checks the four wounded gaits against
  simulation travel, planted joints, interruptions and casualty deadlines.
  Count trio advances with a stationary
  partner separately in the long run.
  Teamplay runs `test-voxel-territory-perception.mjs` for personal sight,
  light and dark range limits, the 20 m team radius, the 6 m step cutoff
  and 2 m quiet scout limit, reactions
  behind smoke and group escape from falling walls. The collapse suite
  verifies escape on a higher floor with a protected bot beneath it.
  Check the 5 m wounded cue, single responder, both actions, cleared goals
  and approach cancellation on sight loss, displacement and revival.
  In the presentation suite check footfall variation, eased reversals,
  held crouch transitions and positional voice levels at 0, 1.5 and 3 m.
  Check neck turns across the yaw seam, matching first-person and world
  grips on ladders, camera detachment and the four knife reactions.
  Sample actual cover at shot time, stationary partners and prone shots.
  Reject two living prone bots on one side or a sliding sentry.
  Check flanks against a stationary actor on the street and through each tunnel
  in both directions. Count covered advances, arrivals behind the observed spot
  and tunnel crossings initiated by a diversion separately from ordinary patrols.
  Run `npm run test:voxel-territory` for the short gate and
  `node scripts/test-voxel-territory.mjs 100` for balance and observed bot
  equipment use across the seven sites. Check stops, repairs and breaches on Frostpass.
  Count mortar impacts, knife hits, uniform
  changes, scout reveals, mine placements and completed mine scans separately.
  The long run also reports consecutive
  movement reversals and the longest uninterrupted climb. See
  `../ui/js/desktop/apps/voxel-territory/AGENTS.md` for behavior and browser coverage.
  `node scripts/preview-voxel-territory.mjs [locale]` assembles an offline HTML
  preview from the verified runtime in ignored `ui/reports/voxel-territory/`.

<!-- pinball:start -->
- Pinball: `npm run build:pinball` (`build-pinball-assets.mjs` then `build-pinball.mjs`),
  `npm run test:pinball` (`test-pinball.mjs` runs the `test-pinball-*.mjs` suites and the
  `lib/pinball-sim.mjs` / `lib/pinball-shots.mjs` helpers), and the read-only `--check` modes of
  `build-pinball.mjs` and `build-pinball-assets.mjs`. `pinball-dev-server.mjs` serves the harness at
  `/harness`. No Blender or Python generator is involved; `assets/pinball/prepare.py` only converts
  retained ImageGen masters. Browser verification is
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run DesktopPinball`; `AURAGO_PINBALL_GPU=1` permits the
  available hardware renderer for captures.
<!-- pinball:end -->

- `node scripts/test-desktop-icon-resolver.mjs` checks all seven Desktop icon
  catalogs and their files, shared mini aliases/SVG symbols, and EasyDrag's
  literal app-local icon calls. `TestDesktopAllAppIconsBrowser` verifies every
  built-in app identity and the shared action supplements in light and dark.
- `node scripts/test-desktop-icon-refresh.mjs` checks icon node identity, size and scale, inheritance cycles, per-app choices, shared index retries and late responses after theme changes.
- `python scripts/test-pet-notices.py` reproduces the catalog's scoped model notices
  and verbatim humanoid license copies without Blender or touching model bytes.
- 3D pets: Blender runs `assets/desktop-pets/build_model.py` (Punk),
  `build_zombert.py -- --pet=<folder>` (nineteen active VARCO humanoids),
  `build_quadruped_pet.py -- --pet=<folder>` (three native quadruped rigs), or
  `build_creature_pet.py -- --pet=<folder>` (eight active anatomical creatures).
  `node scripts/build-punk-pet-motions.mjs --pet=<folder>` retargets pinned
  Mesh2Motion clips; `build-creature-pet-motions.mjs --pet=<folder>` generates
  original anatomical creature movements. Both use `pet-skeleton.mjs` offline.
  `node scripts/test-punk-pet.mjs` checks encoded texture sizes, skin/motion
  provenance and real Chrome/Edge WebGL interaction/failure/disposal behavior.
  Rebuild all eleven active creature packs after their generator changes. The test
  accepts all 31 catalog folders with `--pet=<folder>`; its default
  and the humanoid motion builder's default remain Punk.
  `node scripts/test-desktop-pet-motion.mjs` checks sprite/model roaming cadence,
  refresh continuity, explicit settings, motion preferences and teardown with
  a deterministic clock. The native test also walks through repeated refreshes.
  `node scripts/test-pet-gestures.mjs` checks the seven Desktop gestures on
  every skeleton, ground contact, loop seams and all action translations.
  Hana and Vampir additionally check edge deformation across 111 sampled poses.
  `vampire-pet-motions.mjs` adds the original, hash-bound tentacle layer to the
  vampire's CC0 body clips; its 69-joint model is authored by `vampire_rig.py`.
  `repair-hana-pet.mjs` applies its current hash-bound report to isolated LOD
  faces (never more than 5%); rebuild Hana's motions and repeat the test afterward.

- Aura Drift mascots: `build-aura-drift-pets.mjs [--check]` curates nine stationary
  three-clip packs from existing Desktop models/motions; original assets stay
  unchanged. `test-aura-drift-pets.mjs` checks track clearance, prop reservations,
  source hashes, budgets and anchored motion. Native checks use
  `TestDesktopAuraDriftPetDecorBrowser`.
- Aura Drift: `node scripts/test-aura-drift-audio.mjs --fast` checks the pack and
  requested-music queue priority; the full run also decodes assets with FFmpeg.
  `node scripts/test-aura-drift-fx-resources.mjs` checks ordered FX initialization
  and the optional fallback when a stale loader omits its resource module.
- Runenpfad: `node scripts/test-runenpfad-sim.mjs` validates sprite packs, campaign and tower stages, hero abilities, enemy counterplay, rune trails, sky rays, upgrades, saves and floating-label keys. `node scripts/test-runenpfad-obstacles.mjs` covers thorn rollers and moon steps. `node scripts/test-runenpfad-gauntlets.mjs` covers the campaign gauntlets (structure, scripted solutions for both heroes, fairness windows and naive-run failures). `node scripts/test-runenpfad-audio.mjs` checks the event audio. `node scripts/test-runenpfad-echo.mjs` verifies the six puzzles, hints, both endings, saves, comet races, cues and locales. `scripts/build_runenpfad_art.py --check` verifies generated sheets and provenance. `TestDesktopRunenpfadBrowser` plays through the encounters in Chrome.
- `node scripts/test-runenpfad-pixelcore.mjs` loads Runenpfad in desktop order and checks procedural art, motion, canvas lifetime, platform eligibility and the first gate with a recording canvas. The browser test covers the actual game window.
- StarTrader: `npm run test:startrader` runs the locale check (`startrader-i18n.mjs --check`), the music suite and the asset check (`test-startrader-assets.mjs --allow-missing`). `npm run test:startrader:play` flies the new captain's game (`test-startrader-life.mjs`, `test-startrader-helm.mjs`). The 19 Node suites `test-startrader-*.mjs` include `test-startrader-janus.mjs` for the rescue, time trials, cargo and market depth. The simulation tests share `startrader-test-kit.mjs`, which loads the DOM-free core in a guarded `vm` sandbox from `assets/startrader/modules.json`. `startrader-i18n.mjs` writes `ui/lang/startrader/*.json` from the text fragments (`--check`, `--report`). `startrader-dev-server.mjs [port]` serves the game without the desktop at `/harness` (default port 8794, 127.0.0.1 only). The art build is `build_startrader_art.py` (`--import`, `--write`, `--check`, `--list`). Asset steps are in `assets/startrader/AGENTS.md`.
- Sprite packing: `pack_game_sprites.py` fills the ten-column grid from reviewed
  rectangles or native RGBA poses rendered by Node in `production/pose-sheet.mjs`.
  Preserve original frame indices, including both human climbing rows. Multi-frame
  clips must move when viewed as complete objects. `test_pack_game_sprites.py`
  checks reproducibility and animation controls; `test-game-maker-sprites.mjs`
  checks actual helper loading, registration, facing and climbing transitions.
  Artifact replacement stages a complete temporary file beside its destination,
  preserves the previous file on failure and skips unchanged bytes.
- Chat regression fixtures load the shared `shouldShowAgentToolStatus` policy before
  the Desktop chat module, matching production order. Camera preference assertions
  allow only the non-secret viewing fields and the optional `sound` flag (default false).
- Camera creative controls: `node scripts/test-camera-creative.mjs` (also
  `npm run test:camera`, chained into `test:ui-regressions`) checks the
  cover-aware crop maths, zoom/ratio masks, look availability, panel lifecycle
  and disposal with a DOM-free controller stub. `go test ./ui -run DesktopCameraCreative`
  pins the module contract and all sixteen `desktop.camera_*` locale sets.
- Sheets: `build-sheets-vendor.js [--check]` bundles the pinned Univer packages with upstream formula-progress timer disposal. Regenerate engine, worker and manifest together.
- Storymaker: `build-storymaker-vendor.mjs [--check]` bundles the exact PixiJS/GSAP lock versions and included notices; `build-storymaker-catalog.mjs [--check]` packages retained ImageGen masters offline. `test-storymaker-raster-browser.mjs` owns native renderer, rig-matrix, environment and seek-parity acceptance; see `../assets/storymaker/ASSET-CONTRACT.md`.
- Storymaker agent references: `storymaker-tests/24-agent-reference.mjs` executes the embedded effects and SVG-asset examples with GSAP and checks reverse/random/restarted seeks in every aspect. `test-storymaker-raster-browser.mjs --agent-reference --canvas` or `--svg-reference --canvas` substitutes the selected example in the real opaque-origin player, retaining strict CSP and software fallback checks.
- Storymaker articulation: `storymaker-tests/25-model-characters.mjs` checks real model topology, attached lip boundaries, recessed mouth openings, stable skulls, smoothed speech, poses and reverse seeks. `build-storymaker-models.mjs` writes derived models atomically and skips unchanged bytes.
- Native `--matrix`, `--combinations` and `--speech --character char.hoodie --canvas` render poses and speech through the real player; repeat for `char.professor` and `char.punk`. Speech clips are three-second face close-ups covering every mouth shape and the closing pause; matrix frames retain full figures. FFmpeg is required for speech clips; numeric topology checks do not replace visual acceptance.
- Strudel: `node scripts/build-strudel-vendor.mjs` rebuilds the pinned runtime,
  license notices, source ZIP and integrity manifest from the npm lock. `--check`
  regenerates in memory and compares without writing. Resolve inputs from the
  repository root; source archives include the integration and its build inputs.
- Synth Studio Tracker:
- `build-tracker-vendor.mjs` owns `ui/js/vendor/tracker/`: `--check` is fast, `--rebuild-check` does a full emsdk rebuild, and `--verify-sources` applies when UADE ships.
- `build-tracker-samples.mjs [--check]` owns the ST-01..ST-10 pack.
- `build-tracker-demos.mjs` builds the seven demo MODs from `tracker-demos/<id>.mjs` with `tracker-demos/lib.mjs` (notation, synthesized kit, BS.1770-4 meter, Worker-equivalent render). `--pick` re-chooses the ST drum samples into `tracker-demos/picks.json`; run it after the ST pack changes. `--check` rebuilds in memory and compares the MOD bytes and `demos.json` (loudness and `sha256Render`). `--wav <dir>` writes the renders.
- Tests live in `test-synth-studio-tracker.mjs`, one `p<plan>` section per area, and run with `npm run test:synth-studio`.
- Synth Studio SID Studio:
- `build-sid-vendor.mjs` owns `ui/js/vendor/sid/` (three engines, manifest, licences, `sources.zip`): `--check` is fast, `--rebuild-check` does a full emsdk rebuild, `--verify-sources` checks the corresponding sources. It runs emcc for the three SID engines.
- `build-sid-content.mjs [--check]` owns the C64 ROMs and the 50 HVSC tunes with `hvsc/index.json`.
- `build-sid-demos.mjs [--check]` builds the seven demo songs from `sid-demos/<id>.mjs` with `sid-demos/lib.mjs` (`.sng`, goatexport `.sid`, length, loudness gate, `sha256Render`).
- Tests live in `test-synth-studio-sid.mjs`, one `p<plan>` section per plan, and run with `npm run test:synth-studio`.
- `build-speech-vendor.mjs` owns `speech.wasm` and `manifest.json` in `ui/js/vendor/speech/`, built from the three adapted MAME cores in `tools/speech-wasm/` with the emsdk version in `tools/speech-wasm/emsdk-version.txt`: `--check` is fast, `--verify` rebuilds and compares.
- `build-speech-content.mjs` owns the pinned downloads in `tools/speech-content/sources.json`: the SC-01A and AL2 ROMs, `cmudict.bin` and `de-rules.json`. `--check` is offline, `--pin` records new hashes, and `AURAGO_SPEECH_CACHE` sets the download cache.
- `build-speech-ti99.mjs` validates `ti99-phones.json` and re-derives `ti99-golden.json` (`--check`); `--audition` renders test words for listening; `--pin` renews the golden frames after a deliberate change of the model; then run `node tools/speech-wasm/measure.mjs --write`.
- Retro Speech tests live in `test-synth-studio-speech.mjs`, one `p<plan>` section per plan; `p6Acceptance` checks the presets and audits the `rs_*` strings in 16 languages. They run with `npm run test:synth-studio`.
- System World: `node scripts/build-system-world.js --check` verifies the pinned
  Three.js 0.188.0 renderer bundle; `node scripts/build-system-world-spot.mjs --check`
  reproduces the meshopt companion from its hash-pinned BSD-3-Clause source;
  `node scripts/test-system-world-companion.mjs` checks the companion's patrol and provenance.
  `node scripts/test-system-world-draws.mjs` checks camera culling, colour alignment,
  shadow refreshes, animated part visibility and instance buffer teardown.
  `node scripts/system-world-picture-checks.mjs budget-check` reads the frame budget
  (`scripts/system-world-budget.json`). The survey's harbour scenes (`harbour-day`, `harbour-evening`,
  `harbour-night`) and `overview-day` are in `scripts/system-world-survey.scenes.json`.

- Run `bash -n <path>` for each changed shell script.
- Parse changed PowerShell with `System.Management.Automation.Language.Parser`.
- Run `node scripts/test-easydrag.mjs` for EasyDrag UI module and pack wire-contract checks.
- Run `node scripts/test-easydrag-approvals.mjs` for approval DTO, bounds, review-safety and blocked-reason checks.
- `python scripts/test-prepare-phonon.py` covers archive integrity, API routing, bounds and GitHub/Hugging Face credential separation. Run it with relevant `go test ./internal/audit` release/install/build contracts.
- Chibi Sensei: `test-chibi-sensei-model.mjs` runs the pure readiness, primary-action, table-reducer, mood, preflight grouping, overrides validation, run timeline, failure-text and metrics-reload logic, the chart layout, the event-stream parser and `chatStream`, the chat reducer and limits, the runtime view and the Test-step helpers of the desktop app in a vm.
- HomeDash: `npm run test:homedash` (`test-homedash-ui.mjs`) runs every `homedash-tests/*.test.mjs` in a vm with the strict fake DOM `homedash-tests/dom.mjs`, including the stylesheet and source guard (`css-lint.mjs`, `guard.test.mjs`) and the M1 token freeze (`m1.test.mjs`). It runs on its own, not through `test-ui-regressions.mjs`; contracts: `../ui/js/homedash/AGENTS.md`. `homedash-freeze-tokens.mjs` (run directly with `node`) rewrites `ui/testdata/homedash-lab/token-freeze.json` from the six frozen CSS parts; run it only after the lead approves a token change, then rerun `npm run test:homedash`. Without an approved change the JSON must not change.

## Child DOX Index

None.
