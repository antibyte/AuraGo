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
  `runtime-entry.mjs` belongs to the three.js vendor bundle. Only its WebGL GTAO add-on comes from `three-gtao` (r187). Build against a single current Three.js runtime and check `node scripts/build-aura-drift-vendor.mjs --check`.
- Runtime payload: `ui/3d/aura-drift/v1/` (12 GLBs, 18 MiB limit, `manifest.json`, `LICENSE.txt`; exact bytes in the manifest).
  Written only by `generate.py`, the manifest only by `--only manifest` (a partial `--only` run
  emits a partial manifest, so regenerate the whole pack before shipping). Adding a prop means adding
  its node to `scripts/test-aura-drift-assets.mjs`, its tags to `kit/meta_*.py`, and its placement
  to `AD.SCATTER` or `AD.furnitureProps` so it is actually visible. A prop in `shared.glb` can only
  be reached through `AD.furnitureProps`: `AD.scatterProps` places into the biome's own kit.
- Audio inputs: `audio/sources.json` (8 hash-pinned CC0 sources, 9 sfx group overrides),
  `audio/elevenlabs-masters.json` (every other sfx and engine file), `audio/elevenlabs-songs.json`
  (menu, results and the eight race loops) and `audio/README.md`. The sound pack itself is
  `ui/3d/aura-drift/audio/` and is written only by `scripts/build-aura-drift-audio.mjs`
  (`--masters <dir>`, `--songs <dir>`, `--write --sources <dir>`; masters and downloads are never
  committed). Credits are in `ui/3d/aura-drift/audio/LICENSE.txt`. No shipped file is synthesised
  by the build; `scripts/aura-drift-synth/` only keeps the recipe names the CC0 overrides need
  and the music arranger.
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
- Hero props: `heroes/` holds the eight image-to-3D props (roster `heroes.json`, one `<id>/generation.json`
  and `reference-prompt.txt` per prop, `build.py` for Blender 5.3). The built GLBs are
  `ui/3d/aura-drift/heroes-v1/` (manifest written by `build.py`, notice `NOTICE.txt`, not MIT). Never edit
  the built files; the raw Tripo downloads stay outside the repository and are checked by SHA-256.
- Picture pack: `pictures/` holds `pictures.json` (prompts and SHA-256 pins of the raw 1024 px pictures:
  portraits, marshal, weapon icons, brand mascots). `scripts/build-aura-drift-pictures.py --raw DIR` builds
  `ui/3d/aura-drift/pictures-v1/`; `--check` compares it with the manifest. The raw pictures are not
  committed. Notice `pictures-v1/NOTICE.txt`, not MIT.
- Rigged road animals: `animals/` holds the Tripo-generated and Tripo-rigged cow, sheep, llama, penguin
  and crab (roster `animals.json`, build `build.py`, per-animal `generation.json` provenance). Its
  models are PRIVATE and not MIT; the notice is `ui/3d/aura-drift/animals-v1/NOTICE.txt`. Its contract
  is `animals/AGENTS.md`, the pack's `ui/3d/aura-drift/animals-v1/AGENTS.md`. These models are not
  written by `generate.py` and are outside the MIT pack.
- `kit/export.py` stages each GLB beside its destination and atomically replaces it only after
  export succeeds; readers never receive a truncated model. `check_export.py` checks failure
  preservation, successful promotion and staging cleanup with a local exporter fixture.
- The eight cars are NOT part of this kit or of `v1/`: they are Tripo models in `ui/3d/aura-drift/cars-v2/`, made by
  `cars/` (`build_geometry.py` in Blender, `build_textures.py` in Python; roster `cars.json`, provenance
  `cars/<id>/generation.json`). Their models are PRIVATE and not MIT; the notice is `ui/3d/aura-drift/cars-v2/NOTICE.txt`,
  the contract `cars/AGENTS.md` and `ui/3d/aura-drift/cars-v2/AGENTS.md`. `generate.py` neither builds nor lists them.
- Twenty selected scenery/shared props retain reviewed reconstructions in `reviewed/`;
  `kit/reviewed_assets.py` applies them after each procedural builder. Preserve native node names, hierarchy,
  audience children and placement bounds.
- Preview renders and scratch builds go outside the repository (`D:\tmp\agdrift-shots`, `D:\tmp\agdrift-build`).
- Generated scratch folders under `assets/aura-drift/build/` are git-ignored.

## Local Contracts
- Contract source: section 3 (GLB asset contract) of `plans/2026-11-06-aura-drift-3d-overhaul.md`.
- Authored in the glTF frame (Y up, metres, nose +X, right +Z). Models are texture-free, with UVs only on `face` meshes.
- Deterministic: seeded `core.rng_for`, no time, sorted iteration. Two runs must give equal SHA-256.
- Every module is MIT licensed, starts with a docstring and stays under about 400 lines.
- Group modules (`car_<id>.py`, `items.py`, `track_parts.py`, `animals.py`, `shared_props.py`, `scenery_<biome>.py`)
  expose `build() -> core.Model` and are discovered by `generate.py`; parallel authors never edit `generate.py`
  or the manifest.
- Keep the `kit/track_parts.py` gantry footprint in `kit/meta_track.py` in sync with its truss.
  Five independent `light_1` through `light_5` children run along +Z and face the starting grid.
- Budgets live in the validator (shared.glb 1.75 MiB, scenery
  kits 1.1 MiB each, pack 18 MiB; per-prop 450/1200/4500/14000 triangles by tag). Check after each build.

## Verification
- `"D:\Blender 5.2\blender.exe" --background --factory-startup --python <abs>/assets/aura-drift/generate.py -- --only manifest --out <abs>` (the manifest of the 12 GLBs; the car pack has its own, written by `cars/build_textures.py`)
- `AURAGO_AURA_DRIFT_ASSETS_PARTIAL=1 node scripts/test-aura-drift-assets.mjs` (partial packs) or without the variable (full pack).
- `node scripts/test-aura-drift-animals.mjs` (rigged animal pack contract and clip rate helper).
- `node scripts/build-aura-drift-audio.mjs --check` (audio pack, read-only, no ffmpeg) and `node scripts/test-aura-drift-audio.mjs`.
- `node scripts/test-aura-drift-heroes.mjs` (hero pack) and `node scripts/test-aura-drift-pictures.mjs` plus `python scripts/build-aura-drift-pictures.py --check` (picture pack).
- Visual review: `--preview <abs scratch dir>`, then read the PNGs.
- `"D:\Blender 5.2\blender.exe" --background --factory-startup --python-exit-code 1 --python <abs>/assets/aura-drift/check_export.py` (atomic-export self-check).
- Model and sound changes are followed by a regenerate and a commit of the pack together with the kit.

## Child DOX Index
| Area | Guide | Scope |
| --- | --- | --- |
| Reviewed reconstructions | `reviewed/AGENTS.md` | Retained geometry, provenance and offline replacements of scenery and props. |
| Tripo cars | `cars/AGENTS.md` | Car sources, roster, build scripts, provenance; models are not MIT. |
| Car pack | `../../ui/3d/aura-drift/cars-v2/AGENTS.md` | Built car GLBs, manifest, NOTICE; never edited by hand. |
| Surface pack | `../../ui/3d/aura-drift/surfaces-v1/AGENTS.md` | Built photographic surface sets, facade and plant atlases, NOTICE; sources in `surfaces/` (`tex.py`, `facade.py`, `atlas.py`). |
| Mascot motions | `../../ui/3d/aura-drift/pets/AGENTS.md` | Shared Desktop models, stationary clips, clearance and GPU budgets. |
| Landmarks and giant spider kit | `landmarks/AGENTS.md` | VARCO landmark and spider sources, roster, spider rig, provenance; models are not MIT. |
| Landmark pack | `../../ui/3d/aura-drift/landmarks-v1/AGENTS.md` | Built landmark and spider GLBs, manifest, NOTICE; never edited by hand. |
| Rigged road animals | `animals/AGENTS.md` | Tripo animal sources, roster, authored clips, provenance; models are not MIT. |
| Animal pack | `../../ui/3d/aura-drift/animals-v1/AGENTS.md` | Built rigged animal GLBs, manifest, NOTICE; never edited by hand. |
| Hero props | `heroes/README.md` | Tripo hero sources, `build.py`, provenance; built pack `ui/3d/aura-drift/heroes-v1/` (not MIT, NOTICE). |
| Picture pack | `pictures/README.md` | Raw picture pins and the builder; built pack `ui/3d/aura-drift/pictures-v1/` (not MIT, NOTICE). |
