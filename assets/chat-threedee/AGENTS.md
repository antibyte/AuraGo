# ThreeDee duel robot authoring

## Purpose
Own the build of the two rigged robots of the ThreeDee chat theme.

## Ownership
- Authoring: `build_robot.py`, `check_robot.py`, `README.md` (rig reference: bones, axes, limits, empties).
- Sources: `ui/3d/robot.glb` and `ui/3d/redrobot.glb`. System World also builds on `robot.glb`; never change it here.
- Runtime payload: `ui/3d/chat-threedee/v1/` (two GLBs, three still pictures).
- Runtime code: `ui/js/chat/threedee/` and `ui/js/chat/threedee-shader.js`, owned by `ui/AGENTS.md`.

## Local Contracts
- Bone names, the empties `muzzle_*`, `jet_*` and `chest_lamp`, the mesh names `body` and `visor` and the visor UVs are
  the contract with the runtime. Change both sides together.
- The white robot has no legs; the red one stands on two nozzles.
- The models are derivatives of existing artwork. Do not label them as new MIT-licensed work.
- A rebuild is not byte-identical (texture islands are packed differently). Build into a scratch folder, compare the
  sheets, then replace the shipped model.
- Geometry is Draco-compressed, textures are WebP. Intermediate files, sheets and `.blend` files stay outside the
  repository.

## Verification
- `check_robot.py -- <white|red>`: look at the contact sheets.
- `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run ThreeDee`.

## Child DOX Index
None.
