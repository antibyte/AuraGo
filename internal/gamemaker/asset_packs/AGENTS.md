# Purpose

Offline sprites, 3D models, effects and audio for Game Maker Studio and its agent.

# Ownership

This folder owns twenty-two fixed-grid runtime PNG/JSON pairs, `catalog.json`, and retained
source artwork, native pixel renderers and instructions under `production/`.
`aurago-low-poly/` additionally owns 220 generated runtime model records, GLBs,
shared animation clips, WEBP previews and MIT license. Its editable Blender
sources and production scripts live in `assets/game-maker-low-poly/`.
The Go service, authenticated HTTP routes and Studio UI remain with their
parent owners. Only the runtime pairs/catalog enter the external resource set;
production artwork is excluded from both the executable and that set. The model
runtime files enter the same resource set; no .blend or authoring scripts do.

# Local Contracts

- `aurago-effects` and presentation plans use 1.0.0. `aurago-sounds` 1.1.0
  contains 78 mono one-shots and 12 stereo loops. Resolve each pack's own
  version for imports, generated audio paths and exports. Publish selected IDs
  and environment dependencies atomically, preserving older and modified copies.
  GamePlan schema 3 adds optional presentation. Schemas 1/2 remain compatible.
  Production and licensing belong to `assets/game-maker-presentation/AGENTS.md`.

- Four additional packs are produced by `assets/game-maker-worlds/`: 120 marine
  GLBs, the same 120 motifs in separate top/side pixel packs and 240 isometric
  entries. Runtime caps are 48/20/16/40 MiB plus 4 MiB shared helpers. All four
  use explicit 1–64 asset selections and the existing atomic import path.
  Sprite **manifest schema 2** uses multiple PNG atlases (max 2048), arbitrary
  frame rectangles, directions, anchors, event cues and optional roof/front-wall
  layers. This is distinct from the older sheet's content version number.
  The three pixel packs ship as 1.1.0, independently of the 1.0.0 models.
  Resolve each pack's own version and declared files when loading or exporting.

- Catalog `kind` distinguishes `sprite2d` and `model3d`. The 3D packs are
  `aurago-pirates-3d` and `aurago-low-poly` (100 MiB uncompressed for the latter).
  Geometry refreshes preserve IDs and existing project copies. Update all affected
  LODs, bounds, previews and content hashes together.
  GLBs use metres, +Y up/+Z forward, exact local dependency hashes and declared
  clips/sockets. Shared humanoid animation data is stored once.
- `import_pack` requires 1–64 explicit `asset_ids` for 3D. Publish the verified
  dependency closure transactionally; reuse identical files, reject modified
  copies, preserve existing project limits and permissions. Model metadata is
  per asset in project copies. Routes serve only manifest-allowlisted files.

- Twenty-two fixed-grid sheets with ten columns of 64×64 RGBA cells. The two
  human packs have twelve rows (120 frames); the other twenty have ten rows
  (100 frames). Preserve existing frame indices when appending actions. Animation frames
  count as cells. Non-tile objects have real transparent margins; no painted
  checkerboards, labels, grid lines, empty cells or clipped bodies.
- Stable pack/asset IDs and schema/versioned JSON describe every cell and
  animation. Preserve ordered frames, direction, origins, timing and provenance.
  Metadata is English. Repeated source poses are explicit holds. Side views
  face right; top-down humans/creatures cover four directions.
- Version 2 records reviewed `entity`, `action`, and `transform` on every asset;
  animations also carry entity/action/direction. `forward_radians` is the actual
  nose direction (0 right, pi/2 down). Only explicit flip_x/flip_y permits flips;
  fixed buildings, cards and terrain do not inherit character rules. Assemblies
  have their own rules and direction, including the left-facing side ambulance.
  Preserve previous project copies. Each new content version imports separately.
- Preserve originals and their hashes. Edit reviewed rectangles/pose selections
  in `production/manifest.json`; rebuild outputs through the pack script. Do not
  manually patch generated JSON/PNGs. No third-party game characters or packs.
- The six character packs and `assets-animated` use version 4. Vehicles, cards,
  `jump-and-run` and `top-down-adventure` use version 3. Native drawings use
  `renderer` and `pose_count` in place of source rectangles. Draw every pose
  from the same local origin, preserving the grid and frame ownership. Local
  `animation_frames` and `frame_rate` control playback. Keep full one-shots
  and distinct cyclic poses. Human `climb_ladder`/`climb_rope` clips use rear
  views with `direction: none`, available from any facing through `playAction`.
  The game owns travel, collision and descent playback; no climbable is baked in.
- `assembly_part` sprites may touch cell edges. Each belongs to an `assemblies`
  recipe with width/height, normalized origin and ordered parts (`asset_id`,
  numeric `frame`, top-left pixel `x`/`y`, optional `animation_id`). Render a
  complete shared canvas before slicing; never resize parts independently.
  Empty outer assembly cells are omitted. Parts of a moving vehicle share
  timing and start together; an individual part may remain visually static.

- Game Maker owns its shared asset packs independently of Desktop games. Removing a Desktop game preserves these packs, their runtimes and the existing asset route.
- Desktop game Runenpfad reads `jump-and-run`, `human-characters-animated`, `monsters-animals-animated`, `robots-drones-animated`, `assets-animated`, `nature-assets` and `aurago-sounds` through the existing asset route without copying those files into `ui/`.

# Work Guidance

- Follow `production/README.md`. Use Node, Pillow 12.2 and nearest-neighbor scaling;
  do not infer transparency by deleting an RGB color. Check source alpha first.
- Review every changed animation on light/dark backgrounds for genuine movement,
  stable scale/ground line, neighboring fragments, directions and transitions.

# Verification

- `GAMEMAKER_PRESENTATION_BROWSER=1 go test ./internal/gamemaker -run 'TestPresentation' -timeout 8m`
- `python scripts/pack_game_sprites.py --check`
- `python scripts/test_pack_game_sprites.py`
- `node scripts/test-game-maker-sprites.mjs`
- `go test ./internal/gamemaker ./internal/server -run 'TestSpritePack|TestGameMakerAssetPack'`
- Studio Assets previews and an exported game using locally packaged Phaser 4.3.0.
- `python assets/game-maker-low-poly/verify.py --boards`
- `node scripts/validate-game-maker-glbs.mjs`
- `python assets/game-maker-worlds/verify.py` and
  `node scripts/validate-game-maker-glbs.mjs aurago-pirates-3d`
- `GAMEMAKER_MODEL_BROWSER=1 go test ./internal/gamemaker -run 'TestModel(PackBrowser|ReferenceExports)' -timeout 8m`

# Child DOX Index

No child contracts. `production/README.md` owns the detailed production brief.
