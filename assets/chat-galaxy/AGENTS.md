# Galaxy research ship authoring

## Purpose
Own the build of the research ship of the Galaxy chat theme.

## Ownership
- Authoring: `build_ship.py` (entry), `ship_mesh.py`, `ship_parts.py`, `ship_textures.py`, `ship_glb.py`, `README.md`.
- Runtime payload: `ui/3d/chat-galaxy/v1/galaxy-ship.glb`.
- Runtime code: `ui/js/chat/galaxy-ship.js` and `galaxy-scene.js`, owned by `ui/AGENTS.md`.

## Local Contracts
- Geometry and textures are made by the scripts alone. No downloaded models, textures or fonts.
- Node names `hull`, `ring`, `dish`, `probe`, `engine.0` to `engine.4`, `beacon.0` to `beacon.7`, `scanner`,
  `probe_bay` and the materials `hull` and `engine` are the contract with the runtime. Change both sides together.
- The ring turns around its own origin on the ship's long axis; its occlusion is baked without the other parts.
- Geometry is Draco-compressed, textures are WebP. Keep the model below 200,000 triangles and 4 MB.
- Build into a scratch folder, look at the result, then replace the shipped model. Intermediate files stay outside the
  repository.

## Verification
- `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run Galaxy`.

## Child DOX Index
None.
