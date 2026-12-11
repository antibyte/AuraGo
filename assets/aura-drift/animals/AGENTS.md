# Aura Drift rigged animals

## Purpose

Own the Tripo-generated, rigged animals that cross the road in Aura Drift: roster, Blender build script
and provenance. The humans' guide is [`README.md`](README.md).

## Ownership
- Authoring: this directory. `animals.json` is the roster (game size, yaw, gait, bone chains and clip
  parameters per animal); `build.py` imports the raw Tripo rig, normalises it, prunes helper bones,
  authors the clips and exports the GLB. Each animal has `<id>/generation.json`.
- Runtime payload: `ui/3d/aura-drift/animals-v1/` (five GLBs, `manifest.json`, `NOTICE.txt`). Its contract
  is [`ui/3d/aura-drift/animals-v1/AGENTS.md`](../../../ui/3d/aura-drift/animals-v1/AGENTS.md).
  The GLBs and the manifest are written only by `build.py`; the notice is maintained by hand.
- Runtime owners: `ui/js/desktop/apps/aura-drift-assets.js` (loading, templates),
  `ui/js/desktop/apps/aura-drift-animals.js` (instances, clips) and
  `ui/js/desktop/apps/aura-drift-actors.js` (placement, modes). The simulation of the animals is in
  `aura-drift-features.js`. Do not change the runtime from this directory.
- Test: `scripts/test-aura-drift-animals.mjs`. Browser check: `ui/desktop_aura_drift_animals_browser_test.go`.
- Licence: these models are **not** MIT. `ui/3d/aura-drift/animals-v1/NOTICE.txt` states the terms
  (the Tripo Studio terms of the generating account). The MIT licence of
  `ui/3d/aura-drift/v1/LICENSE.txt` does not cover them and must not be extended to them.
- Raw Tripo downloads are kept outside the repository (for example `C:\disposable\aura-drift-animals\raw`).

## Local Contracts
- glTF frame: Y up, metres at game size, front along +X, footprint centred on the origin, standing on
  y = 0 (`yaw` in `animals.json` turns the raw Tripo front to +X, `size` sets the height or the span).
- Mesh, skeleton and skin weights come from Tripo and stay unchanged; only the clips are authored here.
  The bone chains in `animals.json` are semantic, because the Tripo bone names are not reliable.
- Clips: `idle` (loop), `walk` and `trot` (loops with a ground speed in m/s) and `flail` (loop, played
  while a hit animal flies through the air). The gait is forward kinematics: every leg chain swings
  about its top joint, the knee bends during the swing phase and the body is pinned to the ground
  through the evaluated mesh.
- Budgets (checked by `scripts/test-aura-drift-animals.mjs`): each animal at most 8 000 triangles and
  0.45 MiB; the whole pack at most 2.5 MiB. The manifest must match the files (bytes, SHA-256,
  triangle count).
- Every animal has a `generation.json` with its Tripo provenance (prompt, options, task and model IDs)
  and the raw SHA-256. `build.py` refuses a raw file whose SHA-256 differs from `generation.json`.
- One text-to-3D task, one rigging task and one export per animal. Do not re-run a task silently;
  record any new run in `generation.json`.
- Never store signed or expiring download URLs, tokens or account data in any file in the repository.
- Raw downloads are never committed. The build reads them through `--raw <dir>`.

## Work Guidance
- Rebuild the whole pack before shipping. A partial `--only` run keeps the other animals' sizes and
  clip speeds from the manifest on disk.
- Check every rebuilt animal with its `--review` renders; renders go to a scratch folder outside the
  repository.
- When adding an animal, change the roster, the runtime table, the test and `NOTICE.txt` together
  (see the README for the steps).

## Verification
- `"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python-exit-code 1 --python <abs>/assets/aura-drift/animals/build.py -- --raw <raw dir> [--only id,..] [--review <dir>] [--stage analyze]`
- `node scripts/test-aura-drift-animals.mjs`
- `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopAuraDriftAnimalsBrowser$' -count=1 -v`

## Child DOX Index
None.
