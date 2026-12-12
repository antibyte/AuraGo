# Voxel Territory

## Purpose

Own the local desktop team FPS. Preserve a period atmosphere with original characters,
levels and audiovisual material. Keep authored detail visible at first-person distance.

## Ownership

- The sibling window adapter owns asynchronous loading, retry and cancellation per window.
  `game.js` owns the lifecycle from menu to results and cleanup.
- `maps.js` defines six sites in campaign order. `world.js` owns collision, sight lines,
  floors and shared route costs. `match.js` owns rules and seeded state. `squad.js`
  owns perception, utility decisions and movement. `worker.js` schedules the simulation.
- `scene.js`, `scenery.js` and `units.js` draw the world and animated figures.
  `fall.js` samples the hit time and last movement from the match snapshot for
  articulated falls and camera descent. Keep collision and revive rules in the simulation.
  `panels.js` owns menus, radio captions and HUD. Styles live in
  `ui/css/desktop-app-voxel-territory.css`. `store.js` owns the local profile.
  `audio.js` owns gesture-gated playback, mixing and cleanup.

## Local Contracts

- Keep rules independent of the renderer, clock and DOM. Use metres, Y up, X/Z map
  coordinates, a seeded random stream, 120 Hz steps and one human plus fifteen bots.
  In self-play all sixteen agents use the same rules. Publish snapshots and drain events
  once per message. Rebuild routes on gate changes. Never aim through unseen walls.
- Every map has three ordered tasks, a secondary flag and two accessible elevated routes.
  Keep transport clearances, flag and objective positions consistent across the simulation,
  tactical map and world. Preserve both sides, five classes, wave deployment and role XP.
- The adapter only imports the built runtime on open. The game loads its own module
  worker. Suspend on loss of focus. Abort, release pointer capture, terminate the worker,
  close audio and storage and release GPU resources when the window closes.
- Store settings, aggregate stats and the campaign mission checkpoint locally in
  IndexedDB `aurago.voxel-territory`. Storage denial leaves the session playable.
  Translate every key in the sixteen desktop dictionaries, including captions.

## Work Guidance

- Use local assets with provenance in `assets/voxel-territory`. Preserve the source
  and payload split. There is no app-specific size cap. Check packaging with assetpack
  after adding media. Keep pack integrity and recovery checks intact.
- Fit window frames and lintels below the cornice on every block. Check multiple
  phases of forward, backward and prone falls including ground contact. Reserve
  separate centred playback for local shots and keep the shared volume control.
- Start the title after user activation. The menu music button controls only the
  theme. Keep one loop across selection changes and fade it out on deployment.
- Use `npm run build:voxel-territory` after source edits. Rebuild the desktop main
  bundle for shell routing, global disposal mapping and module loader changes only.

## Verification

- Run `npm run test:voxel-territory` and `node scripts/test-voxel-territory.mjs 100`.
  The presentation checks cover facade clearance, pose sampling, revival and audio priority.
  At 100+ rounds per map the attack win fraction must be 35–65% on every map.
- Run `go test ./internal/desktop -run TestBuiltinVoxelTerritoryApp` and
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopVoxelTerritoryBrowser -count=1`.
  Use `AURAGO_VT_SURVEY=1` for screenshots under ignored `ui/reports/voxel-territory`.
  Add `AURAGO_VT_FULL_THEME=1` to play through the complete title and loop boundary.
  See `documentation/voxel-territory.md` for optional hardware and pointer checks.

## Child DOX Index

None.
