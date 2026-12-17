# Aura Drift cars

## Purpose

Own the Tripo-generated cars of Aura Drift: roster, the two build scripts and provenance. The humans' guide is
[`README.md`](README.md).

## Ownership

- Authoring: this directory. `cars.json` is the roster (game length `length`, hand-measured wheel centres and radii,
  hue range of the paint, lamp boxes, anchors, moving parts per car); `build_geometry.py` (Blender) cuts the raw Tripo
  mesh into body, wheels, parts and lamps; `build_textures.py` (Python with Pillow and numpy) writes the WebP images, the
  materials, the GLBs and `manifest.json`. Each car has `<id>/generation.json`.
- Runtime payload: `ui/3d/aura-drift/cars-v2/` (eight GLBs, `manifest.json`, `NOTICE.txt`). Its contract is
  [`ui/3d/aura-drift/cars-v2/AGENTS.md`](../../../ui/3d/aura-drift/cars-v2/AGENTS.md). GLBs and manifest are written only by
  the scripts; the notice is maintained by hand.
- Runtime owners: `ui/js/desktop/apps/aura-drift-assets.js`, `aura-drift-actors.js`, `aura-drift-carlight.js`.
- Test: `scripts/test-aura-drift-assets.mjs` (also `test-aura-drift-camera.mjs`, which compares `AD.CAR_VIEW` with the manifest).
- Licence: these models are **not** MIT. `ui/3d/aura-drift/cars-v2/NOTICE.txt` states the terms.
- Raw Tripo downloads (`<id>.glb`) stay outside the repository (for example `C:\disposable\aura-drift-aaa\cars\glb`).

## Local Contracts

- Both scripts take `--raw DIR --work DIR` (`build_textures.py` also `--out DIR`) and optional car ids; there are no
  hard-coded paths. `build_geometry.py` refuses a raw mesh whose SHA-256 differs from `generation.json`.
- Deterministic for a given Blender build: with Blender 5.3 the rebuilt vektor GLB was byte-identical to the shipped one.
- The paint texels are neutralised to near white with their shading, so livery colour times texel gives the livery.
  Alpha of the base image is the livery mask only (0.5 keep, 1.0 paint).
- Keep the node and material contract of `ui/3d/aura-drift/cars-v2/AGENTS.md`.
- One image-to-3D task per car. Do not re-run a task silently; record a new run in `generation.json`.

## Verification

```
blender -b -P assets/aura-drift/cars/build_geometry.py -- --raw <raw> --work <work> [ids]
py -3 assets/aura-drift/cars/build_textures.py --raw <raw> --work <work> --out ui/3d/aura-drift/cars-v2 [ids]
py -3 assets/aura-drift/cars/build_textures.py --out ui/3d/aura-drift/cars-v2 --manifest-only
node scripts/test-aura-drift-assets.mjs
```
