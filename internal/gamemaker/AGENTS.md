# Game Maker Studio

## Purpose

An agent development environment: edit project files, build, observe a browser,
use optional local frameworks/assets and explicitly finish.

## Ownership

- This package owns projects, drafts, builds, browser sessions, revisions,
  exports, optional templates/runtime libraries and Voxel saves.
- Server owns the continuous model run, image delivery, HTTP permissions and
  events; agent owns schemas/bound dispatch; desktop apps own Studio UI.
- User preference: maximum creative and technical freedom within the project.
  No required design, scenarios, evidence quotas, repair phases, starter checks,
  model size floors or imposed editing modes.

## Local Contracts

- Read the project event cursor before loading the project, latest job, plan
  and newest 100 messages. Page older messages by exclusive ID. Keep the
  migration backup before adding history indexes. On completion compact only
  transient events from finished jobs outside the newest 500 project events.
  Retain usage, plans, checkpoints, diagnostics and revision history.
- The Studio asset index contains searchable metadata and preview paths from
  immutable bundled resources. Recheck the live policy on every request.
- One tool-enabled run owns a draft. Cancellation, exhausted budgets, incomplete
  responses and storage failures preserve the draft and last published revision.
  Continuation restores private conversation checkpoints and draft files.
- Report `stream_idle_timeout` through the failed job and its `job_status`
  event only. A stalled model reply must not become a preview diagnostic
  offered for code repair. Verify `TestStreamIdleTimeoutJobEvents`.
- File/asset writes save only. Preserve atomic writes, expected hashes, bounded
  text reads, file/project limits and path/symlink/reparse confinement.
  Batch replacements check the whole original snapshot before writing.
- New projects contain framework-free index.html and game.json metadata.
  HTML/CSS/JS run directly. Existing src/main.ts is bundled to dist/game.js by
  esbuild. Builds never rewrite source or require framework/AuraGo hooks.
  Libraries remain local; no CDN/npm infrastructure is introduced.
- Frameworks, templates (`canvas` plus optional Phaser/Three/Voxel starters),
  local library bundles (`add_library`), craft recipes (`reference` `topic`),
  procedural local `sfx` generation (`vendor/zzfx.js` / `.wav`) and asset packs
  are optional. Their helper contracts apply when used, never as publication
  criteria. Preserve existing runtime versions, source, asset licenses and exports.
- The optional Studio tool `find_assets` delegates selection to a separate agent
  with a short game brief. It reads `SearchAssets` for dimension-compatible art,
  effects and audio. Preserve exact pack and asset or assembly IDs. Only the
  coding agent can choose to import results.
- Asset information reaches the agent in bounded form: `describe_pack` answers
  `AssetPackOverview` (catalog identity, schema/grid, counts, provenance,
  license, compact asset index) because complete manifests exceed the tool
  output limit and Studio runs have no `read_tool_output`; `describe_asset`
  retains the full per-asset metadata, animations and exact assembly recipes.
  `reference` for `phaser`/`three` carries the complete sprite/3D asset helper
  contract (`asset_helper_api`), the presentation wiring (`presentation_api`)
  and drift-checked members against the vendor helper sources; a `model3d`
  `import_pack` result repeats the model runtime guide in `guide`. Vendor
  hints must not claim every `vendor/*.js` is minified: the sprite helper is
  readable source, the 3D/effects bundles are minified builds. Presentation
  examples name the live controller API, never the retired `set_design`.
  `add_library` reuses byte-identical files and rejects conflicting paths,
  including the notices file, before replacing the draft snapshot.
- Forma is optional for writable 3D jobs. Import only exact user-posted library
  IDs and versions, up to eight, or generate a project-local static model from
  complete Forma-Pipe. Publish the verified GLB and single-asset manifest
  together under `assets/forma/<GLB SHA-256>/`, record provenance and retain local
  copies on resume and export. The server owns the live Forma grant and
  `internal/forma` owns the sandbox. Models load through the existing Three
  helper with metres, +Y up and LOD 0.
- Explicit finish builds and requests publication of that exact snapshot.
  Publication rechecks active ownership, permissions, cancellation and public
  source/build hashes under source/build locks. Private conversation changes
  are excluded. Runtime/image observations never veto publication.
- Revision blobs, receipts, rollback, restore, export and saved-game integrity
  remain binding. Old plan/check records are historical, readable data.
- Publication commits the job completion and revision in the same database
  transaction. Failure of either write preserves the prior revision and draft.
- Use a system browser first. If absent, the server may supply an existing
  pinned Chromium. Never install a browser or use Storymaker's configured
  executable for a game. Verify `TestGameMakerPreviewBrowserOrder`.
- Independent previews use a tokenized loopback snapshot server and
  security.LaunchEgressBrowser with job lifetime overriding its two-minute
  default. The Studio window is not a dependency. No main-server credentials
  enter the browser. Keep proxy, SSRF, CSP and private-file isolation.
- Open/reload build current files. Errors and source maps belong to the loaded
  snapshot's build ID. Diagnostics are untrusted, bounded and host-path redacted.
  Keep Chromium's implicit root favicon request blocked outside the snapshot.
  Omit only that browser probe from game diagnostics. Report missing project assets.
  Studio repair sends a fixed localized request and carries errors only through
  `preview_diagnostics`, which the server isolates as external data.
- Screenshots include the rendered HTML viewport and preserve running state.
  No capture count quota: bound each image to 2 MiB, pending images to 8 MiB,
  and retained UI images to three. Keyboard/mouse/touch/wait actions, inline
  `capture` contact sheets (2–6 frames), `viewport` presets (`landscape`,
  `hd`, `portrait`, `tablet`, `WIDTHxHEIGHT`) and read-only `probe` telemetry
  (`window.__gameDebug`) are voluntary tools. Limit the title and HUD to 512
  UTF-16 code units each before reading them from the browser.
- Technical learnings stay in the originating `game-maker:<project>` scope.
  The old `game-maker:studio` scope is retired from Game Maker recall and its
  stored entries are preserved.
- Browser/vision failures are recoverable tool errors. Multimodal coding models
  receive pixels before context fitting; text models use the configured vision
  provider. All model calls retain normal total-budget accounting.
- Completion/cancellation cleans up browser, profile, temporary saves, snapshots
  and images. Published Voxel saves remain separate, authenticated and CAS-versioned.
- Private state never enters previews/exports. Search covers editable project
  text, excluding private paths, managed vendor files and compiled output.
- `swapMu` is a leaf lock around project folder swaps (`publish`, `DeleteProject`), taken last.
  `LockProjectFiles` gives it to the backup copy, which must not wait for the service or database meanwhile.
- While the restore guard next to the database is active, `pruneOrphanBlobs` deletes nothing. A new project
  never takes a `Games/<slug>` folder that exists on disk. `BackupInventory` reads a database snapshot.

## Work Guidance

- Remove obsolete mandatory orchestration instead of adding another bypass mode.
- Prefer relative compiler positions and freely requested images over inferred
  quality verdicts. UI distinguishes interactive preview from the agent view.
- Keep schemas, the shared prompts/tools_manuals/game_maker.md manual, training
  contracts, UI translations and owners aligned. ToolManualID binds the family once.

## Verification

- TestStudioHistoryMigrationAndPaging, TestStudioProgressRetention,
  TestStudioSubscriberLimits and TestStudioAssetIndex cover Studio read limits.
- TestFreeAgentPublishRestoreExport covers HTML and optional Phaser/Three/Voxel,
  source preservation, explicit finish, restore and immutable export.
- TestFreeAgentDraftAndCompilerFailures covers compiler locations, drafts,
  continuation, conflicts and path confinement.
- TestAddLibraryInstallsVendorFilesWithoutOverwritingSource covers identical
  files and conflicting bundle paths with no partial install.
- TestLearningGameMakerKeepsProjectsIsolated covers recall with existing old
  studio entries.
- TestFreeAgentBrowserPreservesState with AURAGO_RUN_BROWSER_SMOKE=1 exercises
  twelve captures/input rounds without Studio, errors and build isolation.
- TestPreviewBootHTMLBrowser uses the same browser opt-in (legacy
  GAMEMAKER_PREVIEW_BROWSER=1 also works) for framework-free readiness,
  hidden/collapsed layouts, runtime/resource feedback and opaque iframe isolation.
- TestFormaGameExportBrowser verifies generated and revision-pinned selected
  models in the published ZIP with the real local Three asset helper.
- TestRetainedFormaModelVerifiesGLB and TestFormaSelectionReusesGeneratedCopyOnResume
  cover project-local integrity and identical generated/imported asset bytes.
- Retain permission, receipt/publication, revision, source and save regressions.
  Developer tests are never a mandatory acceptance pipeline for generated games.

## Child DOX Index

- asset_packs/AGENTS.md: local content, metadata and reproducible packing.
- export/AGENTS.md: revision blobs, fingerprints, receipts and ZIP export.
- validation/AGENTS.md: build diagnostics and historical check records.
- voxel/AGENTS.md: optional Voxel worlds, transactions and saved progress.
