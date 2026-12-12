# Aura Drift model kit

## Purpose
Own the Blender 5.2 generator of the Aura Drift model pack and its pure-Python kit (`kit/`).
`generate.py` is a thin CLI; the humans' guide with the helper reference is [`README.md`](README.md).

## Ownership
- Authoring: this directory. `kit/polish_props.py` owns the six extra trackside props (shared
  balloon bunch and camera tower; alpine waymark, desert parasol, harbour signal mast, metro holo
  arrow); `kit/weather_props.py` owns the six weather props (shared wind sock and rain shelter;
  alpine snow gauge, desert anemometer, harbour storm lantern, glacier drift fence). The shared
  builders return `toy.Parts`, the scenery builders fill a `Piece`.
  `runtime-entry.mjs` belongs to the three.js vendor bundle, not to the kit.
- Runtime payload: `ui/3d/aura-drift/v1/` (20 GLBs, 18 MiB limit, `manifest.json`, `LICENSE.txt`; exact bytes in the manifest).
  Written only by `generate.py`, the manifest only by `--only manifest` (a partial `--only` run
  emits a partial manifest, so regenerate the whole pack before shipping). Adding a prop means adding
  its node to `scripts/test-aura-drift-assets.mjs`, its tags to `kit/meta_*.py`, and its placement
  to `AD.SCATTER` or `AD.furnitureProps` so it is actually visible. A prop in `shared.glb` can only
  be reached through `AD.furnitureProps`: `AD.scatterProps` places into the biome's own kit.
- Audio inputs: `audio/sources.json` (13 hash-pinned CC0 sources, 17 sfx group overrides)
  and `audio/README.md`. The sound pack itself is `ui/3d/aura-drift/audio/` and is written only by
  `scripts/build-aura-drift-audio.mjs --write --sources D:\tmp\agdrift-cc0` (downloads in one folder per source id,
  never committed); its synthesis code is in `scripts/aura-drift-synth/`. Credits are in
  `ui/3d/aura-drift/audio/LICENSE.txt`; engines, menu/results music and all other groups are own synthesis.
  The eight race songs (`music/<biome>-song.ogg`) are YuE2 Studio generations (licence terms NOT verified, open item),
  recorded in `audio/yue2-songs.json` and re-encoded from FLAC masters with `build-aura-drift-audio.mjs --songs <dir>`.
- Check: `scripts/test-aura-drift-assets.mjs`.
- Trackside mascots reuse nine reviewed Desktop pet GLBs. Three-clip motion
  subsets are built by `scripts/build-aura-drift-pets.mjs`, separately from the
  twenty core GLBs and the kit's MIT artwork. The resource contract is
  `ui/3d/aura-drift/pets/AGENTS.md`; original character rights remain unchanged.
- Landmarks and giant spider: `landmarks/` holds the VARCO-generated kit (six biome landmarks, one
  spider with its authored rig, roster `landmarks.json`, per-model `generation.json` provenance). Its
  models are PRIVATE and not MIT; the notice is `ui/3d/aura-drift/landmarks-v1/NOTICE.txt`. Its
  contract is `landmarks/AGENTS.md`, the pack's `ui/3d/aura-drift/landmarks-v1/AGENTS.md`. These
  models are not written by `generate.py` and are outside the MIT pack.
- Rigged road animals: `animals/` holds the Tripo-generated and Tripo-rigged cow, sheep, llama, penguin
  and crab (roster `animals.json`, build `build.py`, per-animal `generation.json` provenance). Its
  models are PRIVATE and not MIT; the notice is `ui/3d/aura-drift/animals-v1/NOTICE.txt`. Its contract
  is `animals/AGENTS.md`, the pack's `ui/3d/aura-drift/animals-v1/AGENTS.md`. These models are not
  written by `generate.py` and are outside the MIT pack.
- `kit/export.py` stages each GLB beside its destination and atomically replaces it only after
  export succeeds; readers never receive a truncated model. `check_export.py` checks failure
  preservation, successful promotion and staging cleanup with a local exporter fixture.
- Softeis retains its native rig scaffold in `kit/softeis_mesh.json.gz`; its body and cone are
  replaced by the reviewed UV reconstruction, as with the other cars. Wheels use
  `cars_common.wheel_accum`; the `cone` child pivots at its roof joint.
- All eight cars and twenty selected scenery/shared props retain reviewed reconstructions
  in `reviewed/`; `kit/reviewed_assets.py` applies them after each procedural builder. Preserve
  native node names, hierarchy, livery/light materials, audience children and placement bounds.
  Window shells use opaque glazing because the reconstructions contain no separate interior.
- Preview renders and scratch builds go outside the repository (`D:\tmp\agdrift-shots`, `D:\tmp\agdrift-build`).
- Generated scratch folders under `assets/aura-drift/build/` are git-ignored.

## Local Contracts
- Contract source: section 3 (GLB asset contract) of `plans/2026-11-06-aura-drift-3d-overhaul.md`.
- Authored in the glTF frame (Y up, metres, nose +X, right +Z). Cars embed one retained UV/WebP
  paint atlas (1024 square, <=350 KiB, opaque, alpha used only as a livery mask); other models
  remain texture-free, with UVs only on `face` meshes.
- Deterministic: seeded `core.rng_for`, no time, sorted iteration. Two runs must give equal SHA-256.
- Every module is MIT licensed, starts with a docstring and stays under about 400 lines.
- Group modules (`car_<id>.py`, `items.py`, `track_parts.py`, `animals.py`, `shared_props.py`, `scenery_<biome>.py`)
  expose `build() -> core.Model` and are discovered by `generate.py`; parallel authors never edit `generate.py`
  or the manifest.
- Procedural car body roles are `paint`, `paint_accent`, `trim`, `glass`, `chrome`, `head_light`,
  `brake_light`; reviewed bodies use `paint`, `trim`, `head_light`, `brake_light`. Wheels use `tyre`.
- Reviewed cars retain welded geometry with per-loop UV seams, angle-limited smoothing and
  neutral part transforms; livery, lights and animation keep their native contract.
- `kit/race_trim.py` adds per-car hardware and updates the tail anchors during the reviewed
  body import. Keep the existing trim and brake slots and the original livery UVs.
- Keep the `kit/track_parts.py` gantry footprint in `kit/meta_track.py` in sync with its truss.
  Five independent `light_1` through `light_5` children run along +Z and face the starting grid.
- Reviewed wheel fits in `reviewed/wheels.json` bind to original model hashes. Preserve
  `source_length`, independent axle dimensions, downward-open clearances and regression tread
  witnesses. Wheel node scale preserves mesh instancing; the runtime uses scaled rolling radii.
- Budgets live in the validator (cars 30000 triangles and 1.25 MiB, shared.glb 1.75 MiB, scenery
  kits 1.1 MiB each, pack 18 MiB; per-prop 450/1200/4500/14000 triangles by tag). Check after each build.

## Verification
- `"D:\Blender 5.2\blender.exe" --background --factory-startup --python <abs>/assets/aura-drift/generate.py -- --only cars,manifest --out <abs>`
- `AURAGO_AURA_DRIFT_ASSETS_PARTIAL=1 node scripts/test-aura-drift-assets.mjs` (partial packs) or without the variable (full pack).
- `node scripts/test-aura-drift-animals.mjs` (rigged animal pack contract and clip rate helper).
- `node scripts/build-aura-drift-audio.mjs --check` (audio pack, read-only, no ffmpeg) and `node scripts/test-aura-drift-audio.mjs`.
- Visual review: `--preview <abs scratch dir>`, then read the PNGs.
- `"D:\Blender 5.2\blender.exe" --background --factory-startup --python-exit-code 1 --python <abs>/assets/aura-drift/check_export.py` (atomic-export self-check).
- Model and sound changes are followed by a regenerate and a commit of the pack together with the kit.

## Child DOX Index
| Area | Guide | Scope |
| --- | --- | --- |
| Reviewed reconstructions | `reviewed/AGENTS.md` | Retained geometry, provenance, rigid-part preparation and offline replacements. |
| Mascot motions | `../../ui/3d/aura-drift/pets/AGENTS.md` | Shared Desktop models, stationary clips, clearance and GPU budgets. |
| Landmarks and giant spider kit | `landmarks/AGENTS.md` | VARCO landmark and spider sources, roster, spider rig, provenance; models are not MIT. |
| Landmark pack | `../../ui/3d/aura-drift/landmarks-v1/AGENTS.md` | Built landmark and spider GLBs, manifest, NOTICE; never edited by hand. |
| Rigged road animals | `animals/AGENTS.md` | Tripo animal sources, roster, authored clips, provenance; models are not MIT. |
| Animal pack | `../../ui/3d/aura-drift/animals-v1/AGENTS.md` | Built rigged animal GLBs, manifest, NOTICE; never edited by hand. |
