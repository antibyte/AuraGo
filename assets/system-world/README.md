# System World island authoring

Authoring steps for the System World island payload. The rules are in `AGENTS.md` in this folder. Commands run
from the repository root. Runtime folders are listed in `ui/3d/system-world/AGENTS.md`.

## 1. Land and terrain

```sh
python assets/system-world/island/island.py <work dir>          # height.npy, masks, preview
python assets/system-world/island/bake.py <work dir> ui/3d/system-world/island
python assets/system-world/island/far.py ui/3d/system-world/island [preview dir]
```

`bake.py` writes `terrain.bin`, `terrain.json`, `height.bin`, `masks.webp` and `surface.webp`. `far.py` writes
`far.bin`, `far.webp` and `far.json`.

## 2. Pictures and textures

The pictures are generated with the image tool named in `island-image-sources.json`; the prompt and SHA-256 of each
are recorded there. Then:

```sh
python assets/system-world/island/textures.py <raw dir> ui/3d/system-world/island/tex
python assets/system-world/island/textures_kit.py <raw dir> ui/3d/system-world/island/tex
python assets/system-world/island/plant_atlas.py <picture dir> <out dir>
```

## 3. Models (Blender, background mode)

Each model script exports its GLBs to an empty scratch folder. The plant script needs `atlas.json` from
`plant_atlas.py` in the same folder.

```sh
blender -b -P assets/system-world/island/models/props.py -- <out dir>
blender -b -P assets/system-world/island/models/works.py -- <out dir>
blender -b -P assets/system-world/island/models/rooms.py -- <out dir>
blender -b -P assets/system-world/island/models/interiors.py -- <out dir>
blender -b -P assets/system-world/island/plants.py -- <out dir>
```

Other scripts in `models/` follow the same pattern (`spire.py`, `terminal.py`, `dome.py`, `gates.py`, `memory.py`,
`foundry.py`, `beacon.py`, `pavilion.py`, `tram.py`, `robots.py`). Read each script's header for its arguments
(`PROPS=`, `HALLS=`, `FRAME=`, `[kind,kind]`).

## 4. Pack the kit and check it

```sh
node scripts/build-system-world-island.mjs --raw <out dir>
node scripts/build-system-world-island.mjs --check
```

The pack step uses gltfpack with meshopt and no simplification, compares every packed file with its source, and
writes `ui/3d/system-world/island/kit/manifest.json`. `--raw` defaults to `disposable/system-world/island-raw`.

## 5. Sound

```sh
python assets/system-world/build_island_audio.py --sources <dir> [--only <id>,<id>]
python assets/system-world/build_island_audio.py --check
```

`--sources` takes one folder per id with the chosen take; `island-audio-sources.json` gives the prompt, model and
SHA-256 of each take.

## 6. Views for the map and the arrival screen

```sh
node scripts/render-system-world-views.mjs [--only map,arrival-night] [--raw <dir>] [--encode-only]
```

Needs a GPU, Chrome and Python with Pillow. The script writes `ui/3d/system-world/island/views/`.

## 7. Checks

```sh
node scripts/test-system-world-island-kit.mjs
node scripts/test-system-world-island-sound.mjs
node scripts/test-system-world-budget.mjs
node scripts/build-system-world.js --check
```

Browser review of the result: `node scripts/system-world-survey.mjs --out <dir> --only harbour-day,street-agent --tier high`
(see `documentation/system-world-2.md`).

## Older generators

`build_city.py`, `build_expansion.py`, `build_world3.py`, `kit3.py` and the `*_assets3.py` families are the earlier
kits. Each writes only the folder named in `AGENTS.md`. Their headers say what they deliver. `check_assets.py` checks
the v1 folder; `build_sea_life.py`, `build_audio.py` and `build_island_audio.py` have their own `--check` flags.
