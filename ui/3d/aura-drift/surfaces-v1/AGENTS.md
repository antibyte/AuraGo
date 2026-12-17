# Aura Drift surface sets (surfaces-v1)

## Purpose

Photographic, seamless PBR-lite sets for the ground, the road, rock and walls of the 3D racer, plus three facade
sheets and two plant atlases used by the scenery.

## Ownership

- Files: `<name>.webp` (albedo, sRGB) and `<name>-n.webp` (linear data: R,G = tangent normal xy * 0.5 + 0.5 with +Y up
  in the image, B = roughness; rebuild z), 1024 px, eleven names: grass, forest, gravel, sand, sandstone, cliff, snow,
  salt, asphalt, paving, cinder. `manifest.json` lists `metres` (size of one tile) and `mean` (linear mean colour) per set,
  the facade bay counts and the atlas cells. `NOTICE.txt` is maintained by hand; the images are not MIT.
- Provenance and scripts: `assets/aura-drift/surfaces/` (`tex.py`, `facade.py`, `atlas.py`, `README.md`). The sources are not kept.
- Runtime owners: `aura-drift-surfaces.js` (`AD.surfaces`: shared, ref counted loader with stand-in textures),
  `aura-drift-ground.js` (terrain splat material, road and wall detail layer), `aura-drift-terrain.js`, `aura-drift-road.js`.

## Local Contracts

- A texture request never fails: `AD.surfaces.get(T, file, opts)` returns a 1x1 stand-in at once and swaps the image in
  when the WebP has arrived; a missing file keeps the stand-in (the mean colour, so the palette still reads right).
- The mean colours in `manifest.json` are mirrored by the stand-in table in `aura-drift-ground.js`;
  `scripts/test-aura-drift-surfaces.mjs` fails when they drift apart.
- Shaders divide the albedo by `mean`, so a set must keep a meaningful `mean` when it is re-generated.
- Ground sets must tile seamlessly in both axes; strata in `sandstone` run horizontally.
