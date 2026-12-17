# Aura Drift car pack (cars-v2)

## Purpose

The eight playable cars of the Desktop Aura Drift races as textured PBR GLBs (Tripo image-to-3D models).

## Ownership

- The pack holds eight GLBs (`car-vektor.glb`, `car-kobalt.glb`, `car-lumen.glb`, `car-tundra.glb`,
  `car-softeis.glb`, `car-maehkoenig.glb`, `car-couch.glb`, `car-bertha.glb`), `manifest.json` and `NOTICE.txt`.
- Writers: `assets/aura-drift/cars/build_geometry.py` (Blender) and `build_textures.py` (Python with Pillow;
  GLBs and `manifest.json`). The guide is `assets/aura-drift/cars/README.md`, the roster `cars.json`.
- `NOTICE.txt` is maintained by hand. The models are not MIT; `../v1/LICENSE.txt` does not apply.
- Runtime owners: `ui/js/desktop/apps/aura-drift-assets.js` (loading, stand-ins),
  `aura-drift-actors.js` (rig, wheels, parts, lamps) and `aura-drift-carlight.js` (paint material, lamp glows).

## Local Contracts

- glTF frame: Y up, metres, nose along +X, right side +Z, standing on y = 0.
- Top-level nodes: `body`, `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, the anchors `anchor_exhaust_l/r`,
  `anchor_head_l/r`, `anchor_tail_l/r`, `anchor_weapon` (empties) and the moving parts: softeis `cone`,
  maehkoenig `gnome` (the red hat, pivot at the brim), couch `lamp`. No `blade`, `cushion` or `paint_accent`.
- All four wheel nodes share ONE mesh (hub towards -z); the node scale carries the radius and the width. The right-hand
  wheels rely on the half turn that `AD.carWheelInst` applies.
- Materials: `paint` (body; base colour texture whose ALPHA is the livery mask, 0.5 keeps the texel, 1.0 is
  paint; plus normal and metallic-roughness textures), `tyre` and `trim` (same atlas, full PBR), `head_light` and
  `brake_light` (map plus emissive map), `well` (black matte wheel wells). The paint texels are neutralised to near
  white so livery colour times texel gives the livery. The GLB materials are opaque; alpha must never make a
  material transparent.
- Three WebP images per car (EXT_texture_webp): 2048 px base colour, 1024 px normal, 512 px occlusion/roughness/metalness.
- Budgets (checked by `scripts/test-aura-drift-assets.mjs`): each car at most 36 000 triangles (every mesh counted once;
  the four wheels share one) and 1.75 MiB; the pack at most 14 MiB. The manifest holds bytes, SHA-256, triangles and the
  size of each car (`length`, `width`, `height`, `wheelRadius`, `wheelbase`); the camera test and the stand-ins read them.
- Never edit a GLB or `manifest.json` by hand. Rebuild with the scripts.
- Each car has `assets/aura-drift/cars/<id>/generation.json` with its provenance. No downloads, signed URLs or raw
  Tripo files in this folder.

## Work Guidance

Rebuild the cars with the two scripts and run `node scripts/test-aura-drift-assets.mjs` afterwards. Commit the pack
together with the scripts and the roster that produced it. A new `AGENTS.md` is git-ignored in this repository: use
`git add -f` for this file.

## Verification

`node scripts/test-aura-drift-assets.mjs`, `node scripts/test-aura-drift-camera.mjs` (compares `AD.CAR_VIEW` with the
manifest) and a look at every car in the running game (garage and race, day and night, two liveries).
