# Aura Drift surface sets (provenance)

Runtime pack: `ui/3d/aura-drift/surfaces-v1/` (11 seamless ground/road/rock sets, 3 facade sheets, 2 plant atlases,
`manifest.json`, `NOTICE.txt`). The images were generated with ElevenLabs image generation (gpt-image-2.5) and
processed with numpy/PIL/scipy by the scripts in this folder. The generated source PNGs are not kept in the repository.

- `tex.py`: makes the seamless tiles (minimum error cut tiling, wrap blur), albedo as sRGB WebP and `<name>-n.webp`
  (R,G tangent normal xy, B roughness, linear), and writes the linear mean colour per set.
- `facade.py`: facade sheets and their emissive window masks (`facade-<n>-e.webp`).
- `atlas.py`: packs the plant and branch cards into two RGBA atlases and adds their cells to `manifest.json`.

Run from a working folder that holds `tex/src/*.png` (the generated sources) and `tex/out/`; `atlas.py` writes the
atlases and the manifest straight into `ui/3d/aura-drift/surfaces-v1/`. Runtime owners: `aura-drift-surfaces.js`
(loader, `AD.surfaces`), `aura-drift-ground.js` (terrain splat material, road and wall detail layer).
