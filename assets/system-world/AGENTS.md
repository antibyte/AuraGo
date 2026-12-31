# System World authoring

## Purpose
Source of the System World payload: the island (landforms, models, plants, textures, sound), the older kit
generators that still deliver files, and the review tools. Runtime rules live in `ui/3d/system-world/AGENTS.md`
and `ui/js/desktop/apps/system-world/AGENTS.md`.

## Ownership
- Island authoring: this directory's `island/` subfolder (see the map below). Its generated outputs are written
  to `ui/3d/system-world/island/`.
- Image prompts and provenance: `island-image-sources.json` (pictures generated with the OpenAI Codex CLI,
  built-in image generation) and `arcade-image-sources.json` (games hall: carpet, cabinet art, reef and sprite
  sheets, also Codex). The Galaxa and AuraPinball attract strips are recordings of AuraGo's own games, not generated
  pictures. Sound and music provenance: `island-audio-sources.json` (ElevenLabs). The raw pictures and takes are not
  kept in the repository; the JSON keeps the prompt and the SHA-256 of each.
- Games hall pictures: `island/arcade_art.py` (`py -3.13 island/arcade_art.py <raw dir> <out dir> [prompt dir]`)
  writes `ui/3d/system-world/arcade/` and `atlas.json`; with the prompt dir it also rewrites `arcade-image-sources.json`.
- Older generators (write only the folders named): `build_city.py` (v1, `ui/3d/system-world/v1/`;
  `check_assets.py` ships only `service-drone`), `build_expansion.py` (v2), `build_world3.py` with the shared
  core `kit3.py` and the families `street_assets3.py`, `facade_assets3.py`, `district_assets3.py`,
  `furniture_assets3.py`, `interior_assets3.py`, `life_assets3.py` (v3, raw output in `disposable/system-world/v3-raw/`),
  `robot_assets.py`, `hover_assets.py`, `living_assets.py`, `landmark_assets.py` (called by `build_expansion.py`),
  `render_preview.py` (review only). Re-running one rewrites its folder: check the folder contents listed in
  `ui/3d/system-world/AGENTS.md` first.
- Sea life and sound: `build_sea_life.py` (`ui/3d/system-world/sea-life/v1/`), `build_audio.py`
  (`ui/3d/system-world/audio/`, CC0 recordings listed in `audio-sources.json`), `build_island_audio.py`
  (`ui/3d/system-world/island/audio/`, sources in `island-audio-sources.json`).
- Companion: `spot-source.json` (pinned BSD-3-Clause source); `scripts/build-system-world-spot.mjs` produces `spot.glb`.
- Temporary tools: `disposable/system-world/`; review pictures: `reports/system-world-assets/`. Both ignored.

### Island map (`assets/system-world/island/`)
- Land: `island.py` (height field, writes `height.npy`, masks, preview), `land.py` (plan-to-world twin of
  `sysworld-land.js`), `bake.py` (`terrain.bin`, `height.bin`, `masks.webp`, `surface.webp`, `terrain.json`),
  `far.py` (`far.bin`, `far.webp`, `far.json`).
- Kit: `kit.py` (surfaces with thickness, tubes, metre UVs, AO bake, GLB export), `forms.py` (shared architectural
  forms), `furniture.py` (room furniture), `models/` (Blender scripts, each run with `blender -b -P <file> -- <out dir>`):
  `spire.py`, `terminal.py`, `dome.py`, `gates.py`, `memory.py`, `foundry.py`, `beacon.py`, `pavilion.py`,
  `interiors.py` (with `interiors_parts.py`), `rooms.py`, `works.py`, `props.py`, `tram.py`, `robots.py`,
  `kit_parts.py` (named parts with pivots and clips), `isles.py` (the four small islands, their jetties, stops and
  the lighthouse; plan places in `sysworld-isles.js`). `isles_land.py` shapes the ground under them and dredges the
  harbour fairway; `arcade_art.py` turns the games hall pictures into `ui/3d/system-world/arcade/`.
- Textures: `textures.py` (turns generated pictures into `island/tex/<set>-c.webp` and `-h.webp`),
  `textures_kit.py` (teak, bronze, linen).
- Plants: `plants.py` (branch skeletons, leaf strips, three levels per variant), `plants_species.py`,
  `plants_trees.py`, `plant_atlas.py` (leaf-card atlas `atlas.webp`/`atlas-mips.webp`/`atlas-data.webp`,
  4096 px, 12 px padding).

## Local Contracts
- Runtime axes: x east, y up, z south, front +z. `kit.py` converts to Blender with `V` (x, -z, y).
- Material names in the kit are the contract with `ui/js/desktop/apps/sysworld-materials.js`. Renaming a
  material is a runtime change.
- UVs are metres (u across, v along), so runtime stone, plaster and glass shaders keep their scale.
- Origins of the landmarks equal their plan positions in `sysworld-island-city-layout.js`, for example the
  spire at plan (0, -12), the memory archive at (-43, -10), the integration gate at (43, -10), the mission
  terminal at (43, 36), the knowledge atrium at (-43, 36), the foundry at (-43, -53), the beacon at (0, 36).
- Model ids, footprints, part names and clips of `props.py`, `works.py`, `rooms.py`, `tram.py` and `robots.py`
  are those of the v2 kit they replace; changing one breaks places, colliders and animation calls.
- `robots.py` takes its node names, pivots and animations from `ui/3d/system-world/v2/robot-*.lodN.glb`.
- The land constants in `land.py` and `sysworld-land.js` must stay equal; a change to one is a change to both.
- Textures: the pictures in `island-image-sources.json` are inputs to `textures.py` and `plant_atlas.py`; the
  shipped `island/tex/` and `island/plants/atlas*.webp` are their outputs.
- Original island geometry and pictures carry the provenance in `island-image-sources.json` and
  `island-audio-sources.json` (licence entries in `licences/THIRD_PARTY_LIBRARIES.md`).
- Sea life: `build_sea_life.py` decimates the chat kit's fish (`ui/3d/chat-ocean-life/v1`) for the System World sea;
  the shipped models are light copies, the chat's files stay unchanged.
- Audio recordings: a new CC0 recording needs the user's explicit approval for that download; record its page,
  author, licence and source SHA-256 in `audio-sources.json`. Never hand-edit the shipped `audio/` or `island/audio/`.
- Package budget: a change that moves bytes must keep `scripts/system-world-budget.json` valid (see `ui/3d/system-world/AGENTS.md`).

## Work Guidance
- Generators write deterministic outputs: a second run with the same inputs must reproduce the same bytes.
  Check that before committing a regenerated file.
- Keep raw inputs (Blender sources, downloads, pictures, takes) out of the repository; they live in ignored
  scratch folders.
- Do not add a generator that writes to a runtime folder without a `--check` path.
- Blender preview switches, read from the environment by the model scripts (`kit_parts.py` and `isles.py`):
  - `PROPS`: comma list of model ids to build (default all); `SHOTS`: preview cameras as `name:eye:target:lens;...`
    in metres, x measured from the row start; `ART`: preview pictures as `model/part=file;...`; `SHOT`: name of the
    single row preview; `ROLES`: robot roles for `robots.py`.
  - `CULL`: any value turns on back-face culling in `kit.py` (default off) to show faces pointing the wrong way.
  - `LAND`: path of `height.npy` for `isles.py` (default `D:/sysworld-wonder/land/height.npy`; set it on other machines).
  - `mend` (set per part in the model script, for example the lighthouse base in `isles.py`): after the AO bake, the
    floor points of a level that lie under other geometry take the shade of their lit neighbours, floored at 0.42 and
    scaled by 0.82 (`mend_ao` in `kit.py`). Use it only for a floor that the bake darkens without reason.
- Pictures and takes come from the image and audio tools named in the JSON sources; record the prompt and hash of
  every new one there.

## Verification
- `python assets/system-world/check_assets.py` (v1 hashes and sizes).
- `python assets/system-world/build_audio.py --check`, `python assets/system-world/build_island_audio.py --check`,
  `python assets/system-world/build_sea_life.py --check`.
- `node scripts/build-system-world-island.mjs --check`, `node scripts/build-system-world-v3.mjs --check`,
  `node scripts/build-system-world-spot.mjs --check`.
- `node scripts/test-system-world-island-kit.mjs`, `node scripts/test-system-world-expansion.mjs`,
  `node scripts/test-system-world-v3.mjs`, `node scripts/test-system-world-companion.mjs`,
  `node scripts/test-system-world-hover.mjs`, `node scripts/test-system-world-layout.mjs`.
- Look at the result: `node scripts/render-system-world-views.mjs` (pictures) and
  `node scripts/system-world-survey.mjs --out <dir> --only harbour-day,street-agent --tier high` in a GPU-enabled browser.

## Child DOX Index
None.
