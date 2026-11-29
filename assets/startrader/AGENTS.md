# StarTrader assets — model, picture and text pipeline

This folder holds the scripts and sources that turn the StarTrader art and models into the files the game ships. The
feature guide, with the full step list and the commands, is `../../documentation/startrader.md` (section "Asset pipeline").
The game code that reads these files is `../../ui/js/desktop/apps/startrader/AGENTS.md`.

## What is in this folder

| Path | Kind | Role |
| --- | --- | --- |
| `ship_views.py` | Script | Step 1: cuts the top, side and front views out of a concept sheet |
| `ship_carve.py` | Script | Step 2: carves the volume from the silhouettes, writes the registered pictures and the `.npz` field; `--masks` writes the livery masks of the renders |
| `build_ships.py` | Blender script | Step 3: imports the VARCO model of each ship (`varco_mesh`), fits it to the registered pictures, bakes the views, writes the ship GLBs and renders the top and side pictures (`render_sprites`) |
| `build_extras.py` | Blender script | Step 4: poses the VARCO models of stations, the derelict and the small props, renders their pictures with `render_sprites`, and writes `props.glb` |
| `ship_pack.py` | Script | Step 5: writes `ui/3d/startrader/v1/`, `ui/img/startrader/ships/` and `ships/provenance.json`; `--check` verifies |
| `modules.json` | Source | The module load order of the game (read by the test kit and the dev server; see the game guide) |
| `i18n/en/*.json`, `i18n/<locale>/*.json` | Source | Text fragments of every locale; merged by `scripts/startrader-i18n.mjs` |
| `art/catalog.json` | Generated | Prompts and source hashes of the generated images; written by `scripts/build_startrader_art.py --import` |
| `ships/provenance.json` | Generated | Prompts, hashes and generation records of the painted design sheets; written by `ship_pack.py` |
| `__pycache__/` | Cache | Python bytecode from earlier runs; not source, do not commit it |

`build_props.py` is obsolete. It is the stand-in generator from before the VARCO props; it is being removed together with
its fallback branch in `ship_pack.py`. It is not a pipeline step and must not be run. The props are built by `build_extras.py`.

The image script itself is `../../scripts/build_startrader_art.py`. Its modes are `--import <rawdir> <promptsdir> [ids]`,
`[--write]` (measure the committed WebP files and, with `--write`, write `atlas.json` and `provenance.json`), `--check` and `--list`.

## Generated, source, and never by hand

Generated; never edit by hand, regenerate with the script that writes it:

- `ui/3d/startrader/v1/*` (the GLBs, the masks, `manifest.json`): `build_ships.py`, `build_extras.py` and `ship_pack.py`.
  `LICENSE.txt` is the only hand-written file of that folder.
- `ui/img/startrader/ships/*` (the `top` and `side` renders, the `hero` painting and their masks): `ship_pack.py`.
- `ui/img/startrader/*.webp`, `atlas.json`, `provenance.json`: `scripts/build_startrader_art.py`.
- `ui/lang/startrader/*.json`: `scripts/startrader-i18n.mjs`. The coordinator generates and commits them.
- `ui/js/desktop/bundles/main.bundle.js`: the bundle build (`scripts/build-ui-bundles.js`).
- `assets/startrader/art/catalog.json` and `assets/startrader/ships/provenance.json`: the scripts above.

Source; edit by hand:

- The scripts in this folder, `modules.json`, the fragments under `i18n/`, and the Go and Node tests.
- The station rule: `STATIONS` in `ship_pack.py` (the manifest's `stations` block is written from it). Change it there, not in
  the manifest.
- The list of ships and their weapon slots: `HULLS`, `SHIPS`, and `SLOTS` in the scripts. The slot counts must match `ST.hulls`
  (`ui/js/desktop/apps/startrader/data-hulls.js`).

Not in the repository, by design:

- The painted design sheets from Codex CLI, and the raw image sheets.
- The VARCO 3D image-to-3D outputs (one `<id>.glb` each), and the work folders of steps 1 to 4.
- The painted sheets' generation ids. They are in `ships/provenance.json`; do not copy them into any document.

## How a ship picture is made

- `top` and `side` are orthographic renders of the finished model (`render_sprites` in `build_ships.py`, written as
  `<id>-top.render.png` and `<id>-side.render.png`). The 2D and 3D views therefore show the same ship.
- `ship_pack.py` (`picture_of`) prefers the render and falls back to the registered painting (`<id>-<view>.tex.png`) only
  when no render exists. The fallback is the path without VARCO, where the carved volume is built from the three views.
- `hero` is the three-quarter painting the model was made from.
- With `--varco`, `build_ships.py` (`varco_mesh`) imports the VARCO model, tries the 24 axis rotations and keeps the one whose
  outlines fit the registered top, side and front pictures best, scales it uniformly to the hull length, and takes width and
  height from the model. The carved field is used only when no VARCO model exists for that ship.
- Every shipped ship entry in `ui/3d/startrader/v1/manifest.json` records `"source": "varco"`.

## Rebuilding: what the repository allows

- Repeatable from the repository alone: `ship_pack.py --check`; `scripts/build_startrader_art.py` in its measure, `--check`
  and `--list` modes; `scripts/startrader-i18n.mjs`; and the test suites.
- Not repeatable from the repository alone: steps 1 to 5 (they need the painted sheets and the VARCO outputs) and the
  `--import` mode of the art script. A new ship model needs its original generation.

## Rules that the files depend on

- **Layout.** Each picture and each mask share one layout. The ship's mask is in the GLB's UV layout; a render's mask has the
  picture's pixels. Channels: R is paint zone A, G is paint zone B, B is glow.
- **Liveries.** `ST.shipArt.recolour` is the single livery rule (hue, saturation and value inside each zone). The default
  livery is `null`, the picture as it is. Do not write a second recolour in a script.
- **Coordinates.** Forward is +Z, up is +Y, the ship's left is +X, one unit is one metre, and the origin is in the middle of the
  bounds. The GLBs carry no `hp_*` nodes (Part X4, rule 5); the engine and hardpoint positions are in `manifest.json`.
- **Budgets** (checked by `scripts/test-startrader-assets.mjs` and the scripts): ship GLB 2 MiB and 30 000 triangles; station
  GLB 1.5 MiB and 40 000 triangles; gate GLB 1.25 MiB and 24 000 triangles; `props.glb` 2.5 MiB and 40 000 triangles; all models
  30 MiB; ship pictures 5 MiB; whole game 58 MiB. The image budget is `TOTAL_CAP` in `build_startrader_art.py`.
- **Sizes.** The views read a ship's size from the manifest, not from the catalogue; a VARCO model keeps its own proportions.
- **Props.** `props.glb` holds the nodes `pod`, `rock_0` to `rock_2` (three rocks; Part X4, rule 5), `mine`, `missile`, `buoy`
  and `escape_pod`, all written by `build_extras.py`.
- **Stations.** A dock gets its station model by the rule in `STATIONS`: a clan's dock, then the dock's economy, then an
  asteroid, then the default.

## Verify

```text
py -3.13 assets/startrader/ship_pack.py --check          # packed files against the manifest, no work folder needed
py -3.13 scripts/build_startrader_art.py --check         # images, atlas, provenance; never writes
py -3.13 scripts/build_startrader_art.py --list          # expected ids and whether they are present
node scripts/startrader-i18n.mjs --check                 # locale files against the fragments (run it without --check to write)
node scripts/test-startrader-assets.mjs --allow-missing  # budgets, manifest hashes, sprites and masks per hull
npm run test:startrader                                  # the quick set
```

The Python scripts need Python 3.13 (`py -3.13`), numpy and Pillow; the carve and view steps also need OpenCV and SciPy. The
Blender scripts need Blender 5.2 LTS with `bpy`, `bmesh`, `mathutils` and an OpenVDB module (`openvdb` or `pyopenvdb`).
