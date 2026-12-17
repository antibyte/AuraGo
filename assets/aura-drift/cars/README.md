# Aura Drift cars

Eight image-to-3D cars (concept image from ElevenLabs Creative, mesh and 4K PBR texture from Tripo HD v3.5) made game
ready by two scripts. Output: `ui/3d/aura-drift/cars-v2/` (not MIT, see its `NOTICE.txt`).

1. `build_geometry.py` (Blender 5.x, `blender -b -P ... -- --raw DIR --work DIR [--body 27000] [ids]`): imports
   `DIR/<id>.glb`, welds it, separates the paint by hue (`cars.json: hue`), cuts the four wheels out as one shared tyre mesh
   plus rebuilt hub caps (`front`, `rear`, `src`, `half`), cuts the moving parts (`parts`: softeis cone, maehkoenig gnome hat,
   couch lamp), tags the lamp lenses (`head`, `brake` boxes), decimates body (27 000 triangles) and wheel (3 200), adds wheel
   wells (`well`) and the anchors, scales to `length` metres and writes `<id>-geo.glb` and `<id>-polys.json` into `--work`.
2. `build_textures.py` (`py -3 ... --raw DIR --work DIR --out DIR [ids]`): builds the 2048 px base image (paint neutralised,
   livery mask in alpha, red tail lenses), the 1024 px normal map and the 512 px ORM image as WebP, injects them into the
   GLB, sets the materials (`paint`, `tyre`, `trim`, `head_light`, `brake_light`, `well`) and rewrites `manifest.json`.
   `--manifest-only` only rewrites the manifest.

`cars.json` holds every hand-measured number; look at the result in the game (garage and race, two liveries, day and
night) before shipping. Provenance of each car: `<id>/generation.json`.
