# System World runtime assets

## Purpose
Versioned runtime payload of the System World desktop app: the island (terrain, plants, textures, audio,
views, model kit) plus the older kit folders and the few GLBs the modules still load.

## Ownership
- `island/`: the island payload written by `assets/system-world/island/` and packed by
  `scripts/build-system-world-island.mjs`, `scripts/render-system-world-views.mjs` (views) and the bake/far/plant/texture
  scripts named in `assets/system-world/AGENTS.md`.
- `v1/`, `v2/`, `v3/`: older kit folders. Each keeps `manifest.json` (the measures colliders and tests read) and
  the GLBs listed under Local Contracts. `v1/` and `v3/` have a `LICENSE.txt`; `v2/` has one too.
- `system-world/sea-life/v1/` (under the shared `ui/3d/`): fish and moon-jelly GLBs, `manifest.json`, `LICENSE.txt`.
  Built by `assets/system-world/build_sea_life.py`; do not hand-edit.
- `spot.glb`, `spot.json`, `spot-LICENSE.txt`: the BSD-3-Clause companion derivative. Built by
  `scripts/build-system-world-spot.mjs`.
- `audio/`: six ambience loops, two one-shot recordings, `manifest.json`. Built by `assets/system-world/build_audio.py`.
- `arcade/`: pictures of the games hall (Regatta 88, Corallo, Galaxa and the AuraPinball hall). Built by
  `assets/system-world/island/arcade_art.py`, except the attract strips (see Local Contracts).
- Renderer bundle: `ui/js/vendor/system-world/` (built by `scripts/build-system-world.js`, not part of this folder).

## Local Contracts
- Island payload (`island/`), read by the modules named in brackets:
  - `kit/`: GLBs `<id>.lod0|1|2.glb` and `kit/manifest.json` (schema 1, `total_model_bytes` 39,915,076). Design ids,
    levels and bounds are read by `sysworld-kit.js`. Material names are the contract with `sysworld-materials.js`.
    The island additions are the race boat (`race-boat`), the cabinets (`cabinet-racer`, `cabinet-upright`,
    `cabinet-pinball`), the telephone booth (`phone-booth`), the information terminal and its pylon, the lighthouse,
    the telescope, the `isle-*` set (bank, light, palms, ruin) and the `games-hall` shell.
  - `plants/`: GLB files per species (`pine`, `jacaranda`, `fanpalm`, `cypress`, `palm`, `monstera`, `banana`, ...),
    `atlas.webp`, `atlas-mips.webp`, `atlas-data.webp`, `atlas.json`, bark and palm-bark maps, and `manifest.json`
    (per file: triangle counts per level). Read by `sysworld-plant-assets.js` and `sysworld-plants.js`.
  - `tex/`: colour and height WebP pairs `<set>-c.webp` and `<set>-h.webp` (sRGB colour, grey height, 1024 px). Read by
    `sysworld-terrain-textures.js`, which derives normal, roughness and cavity on the GPU.
  - `terrain.json`, `terrain.bin` (adaptive triangles in 4 x 4 chunks), `height.bin` (uint16 height grid),
    `masks.webp` (R rock, G lush, B sand), `surface.webp` (R/G normal x/z, B ambient occlusion). Written by
    `assets/system-world/island/bake.py`; read by the terrain and nature modules (`sysworld-terrain*.js`,
    `sysworld-nature-build.js`).
  - `far.bin`, `far.webp`, `far.json`: the mountain islands on the horizon. Read by `sysworld-terrain-far.js`.
  - `audio/`: 47 Ogg files and `manifest.json` (schema 1; four music tracks `music-day|evening|night|flight`, then
    water, wind, birds, robot and bell sounds). Added for the boat, islands, booth and games hall: `boat-*`
    (idle, cruise, full, water, start, slam-1..3, ground, moor), `phone-lift`, `phone-hang`, `booth-door`, `coin`,
    `chest`, `fire`, `message`, `windchimes`, `arcade-room`, `music-corallo` and `music-regatta`. Read by
    `sysworld-island-sound.js`, `sysworld-music.js`, `sysworld-boat-sound.js` and `sysworld-place-sound.js`.
  - `arcade/`: the games hall pictures: `carpet.webp`, cabinet art (`galaxa-side`, `corallo-side`, `regatta-panel`,
    `*-marquee`, `regatta-sky`, `corallo-reef`), the sprite sheets `regatta.webp` and `corallo.webp` with `atlas.json`
    (frame places), and the attract strips `galaxa-attract.webp` and `pinball-attract.webp`. Read by
    `sysworld-arcade-hall.js`, `sysworld-arcade.js`, `sysworld-regatta-art.js` and `sysworld-coral-art.js`. Written by
    `assets/system-world/island/arcade_art.py`, except the two attract strips, which that script does not produce.
    The AuraPinball hall art comes from `ui/3d/pinball/v1/`, not from this folder.
  - `views/`: `map.webp`, `arrival-day.webp`, `arrival-evening.webp`, `arrival-night.webp` and `views.json`. Read by
    `sysworld-hud-views.js` and `sysworld-hud-arrival.js`.
- `v1/`, `v2/`, `v3/`: the scene reads their `manifest.json` (measures for colliders, clips and navigation). Of their
  GLBs only `v3/gull` is loaded, because the island kit wins for every design it has (`model()` in `sysworld-scene.js`).
  The rest stays as input: `assets/system-world/island/models/robots.py` takes names, pivots and clips from
  `v2/robot-*`, and the Node tests check colliders and hashes against `v1/service-drone`, `v2/` and the landmark and
  `lobby-*` GLBs in `v3/`. `v1/manifest.json` still lists `data-tram` and `server-rack` for their measures; they have
  no GLB.
- `sea-life/v1/`: the fish and moon-jelly GLBs (`fish-butterfly`, `fish-clown`, `fish-sardine`, `fish-tang`,
  `jelly-moon`, file names `<id>.lod1.glb`), loaded by `sysworld-sealife.js` under `FOLDERS.fish`. The other creatures
  come from the chat and abyss folders.
- `spot.glb`: meshopt-compressed companion. Loaded by `sysworld-companion.js`. A failed load hides the companion only.
- Disk budget: `scripts/system-world-budget.json` has a 200 MiB total and one limit per group (`island/kit` 60,
  `island/plants` 24, `island/audio` 18, `island/tex` 14, `island/views` 4, `island` 8, `v1` 0.5, `v2` 2.5, `v3` 4,
  `ui/3d/system-world/arcade` 3, `ui/3d/system-world` 2.5, `ui/js/vendor/system-world` 4,
  `ui/js/desktop/apps/sysworld` 3, `ui/css/desktop-app-sysworld.css` 1, all in MiB). `scripts/test-system-world-budget.mjs` checks the groups against the files.
- Kit conventions (details in `assets/system-world/AGENTS.md`): x east, y up, z south, front +z; three LODs per design;
  material names are the contract with `sysworld-materials.js`. Manifest hashes, sizes, bounds and triangle counts must
  match the files (`scripts/test-system-world-v3.mjs` for v3).
- Every file is asked for through `assetURL` or `resourceURL(file)` with its full path; both add the version query.

## Work Guidance
- Change a generated file only through its generator (see `assets/system-world/AGENTS.md`); never hand-edit
  `island/`, `audio/` or `sea-life/v1/`.
- When a GLB is added or removed, update the matching manifest in the same change, the budget group if the folder
  moved, and the loader contracts in `ui/js/desktop/apps/system-world/AGENTS.md`.
- Keep every folder listed above; retired designs leave the folder with their manifest entry.

## Verification
- `node scripts/test-system-world-budget.mjs`: disk groups and total.
- `node scripts/build-system-world-island.mjs --check` (island kit), `node scripts/build-system-world-v3.mjs --check`,
  `node scripts/build-system-world-spot.mjs --check`, `node scripts/test-system-world-island-kit.mjs`,
  `node scripts/test-system-world-v3.mjs`, `node scripts/test-system-world-companion.mjs`,
  `node scripts/test-system-world-sealife.mjs`, `node scripts/test-system-world-expansion.mjs`,
  `node scripts/test-system-world-lobby-contract.mjs`.
- `python assets/system-world/build_audio.py --check` and `python assets/system-world/build_island_audio.py --check`
  (audio), `node scripts/test-system-world-island-sound.mjs`, `node scripts/test-system-world-phone.mjs` (telephone
  line and tones), `node scripts/test-system-world-arcade.mjs`, `node scripts/test-system-world-coral.mjs`,
  `node scripts/test-system-world-regatta.mjs`.
- Pictures: `node scripts/render-system-world-views.mjs` needs a GPU and Chrome; run after a change of the city look.

## Child DOX Index
None.
