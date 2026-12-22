# Aura Drift cars

Eight image-to-3D cars (concept image from ElevenLabs Creative, for `vektor` also a drawn front, rear and side view; mesh
and 4K PBR texture from Tripo HD v3.5) made game
ready by two scripts. Output: `ui/3d/aura-drift/cars-v2/` (not MIT, see its `NOTICE.txt`).

1. `build_geometry.py` (Blender 5.x, `blender -b -P ... -- --raw DIR --work DIR [--body 27000] [ids]`): imports
   `DIR/<id>.glb`, welds it, separates the paint by hue (`cars.json: hue`), cuts the four wheels out as one shared tyre mesh
   plus rebuilt hub caps (`front`, `rear`, `src`, `half`), cuts the moving parts (`parts`: softeis cone, maehkoenig gnome hat,
   couch lamp), tags the lamp lenses (`head`, `brake` boxes), decimates body (27 000 triangles) and wheel (3 200), adds wheel
   wells (`well`) and the anchors, scales to `length` metres and writes `<id>-geo.glb` and `<id>-polys.json` into `--work`.
   Normals come from the raw mesh, smoothed along the panels and shared by the corners of a vertex whose angle has a
   cosine above `crease` (0.72; lower means fewer hard edges, fewer vertices and a smaller file).
   Optional per car: `front`/`rear` as `[x, radius, hub height, inner tyre edge]` when the raw wheels do not touch the
   ground or carbon parts reach under them, `half: "front"` (mirror the wheel half without the brake caliper, which then
   stays on the body), `body` (triangle target), `redLens` (the lamp faces have the paint's hue).
2. `build_textures.py` (`py -3 ... --raw DIR --work DIR --out DIR [ids]`): builds the 2048 px base image (paint neutralised,
   livery mask in alpha, red tail lenses, `glass` boxes: windows the generator painted become dark glass), the 1024 px normal map and the 512 px ORM image as WebP, injects them into the
   GLB, sets the materials (`paint`, `tyre`, `trim`, `head_light`, `brake_light`, `well`) and rewrites `manifest.json`.
   `--manifest-only` only rewrites the manifest.

`cars.json` holds every hand-measured number; look at the result in the game (garage and race, two liveries, day and
night) before shipping. Provenance of each car: `<id>/generation.json`.
