# Purpose
Original MIT maritime and isometric Game Maker assets, authored in Blender.

# Ownership
- Maritime designs live in `ships.py`, `sailors.py`, `sealife.py`, `submarines.py`, `nature.py`, `coast.py`, `harbor.py` and `equipment.py`. Use the shared
  Blender geometry, foliage, rig and preview helpers in `../game-maker-low-poly/`.
- Production sources and retained .blend scenes stay here. Only reviewed runtime
  output enters `internal/gamemaker/asset_packs/` and the catalog.
- `isometric_shapes.py` builds the isometric sprite sources. Only that path imports
  `vehicles.py` (low-poly) and `maritime.py` (here); do not delete them as dead code.

# Local Contracts
- `catalog.py` owns 120 maritime motifs and 240 isometric entries. Directions,
  recolours, frames and LODs never increase these counts.
- Runtime limits: pirates-3d 48 MiB, pirates-topdown 20 MiB, pirates-side 16 MiB,
  isometric 40 MiB; additional shared resources 4 MiB. Measure uncompressed files.
- Reuse original AuraGo geometry/rig authoring utilities, not third-party art.
- Export metres, +Y up, +Z forward. Ships retain waterline and named sockets.
- Pixel atlases use schema 2, at most 2048 square, fixed per-asset anchors and
  explicit frame rectangles. Never resize individual animation frames to fit.
- Bake the 1.1.0 pixel packs via `render-pixels.mjs` and `pack_sprites.py --baked`.
  `pixel-camera.mjs` projects a shared envelope over every pose and heading.
  `terrain-pixels.mjs` textures isometric tiles. Sample loops without duplicating
  the endpoint, retain one-shot endpoints and check model hashes before packing.
- Isometric projection is 2:1, 128x64 tiles, 32 px per elevation unit.

# Work Guidance
- Keep 3D-only revisions separate from pixel atlas production. Preserve motif IDs,
  joins and moving pivots, and review the exported preview next to its source.
- Inspect exported GLBs, every animation, joins, sprite directions, independent
  instances and extracted game exports.

# Verification
- Run `python assets/game-maker-worlds/verify.py` and
  `node scripts/validate-game-maker-glbs.mjs aurago-pirates-3d`.
- `audit.py`, `contract.py` and `review.py` in `../game-maker-low-poly/` take
  `--out <draft>` for this pack too; see `README.md`.
- Use the browser exports in `README.md`. Production reports belong in ignored
  `reports/game-maker-worlds/`.

# Child DOX Index
None.
