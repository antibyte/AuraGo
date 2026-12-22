# AuraGolf Tripo model pack

## Purpose

Own the Tripo-generated replacements for kit props of AuraGolf: roster, Blender build script and
provenance. The humans' guide is [`README.md`](README.md).

## Ownership
- Authoring: this directory. `models.json` is the roster (kit prop, triangle budget, material, AO
  weight, rotation); `build.py` imports the raw Tripo model, fits it to the kit prop, bakes it and
  exports the GLB. Each model has `<id>/generation.json`.
- Runtime payload: `ui/3d/minigolf/models-v1/` (thirty-seven GLBs, `manifest.json`, `NOTICE.txt`). Its contract
  is [`ui/3d/minigolf/models-v1/AGENTS.md`](../../../ui/3d/minigolf/models-v1/AGENTS.md).
  The GLBs and the manifest are written only by `build.py`; the notice is maintained by hand.
- `trophy.py` writes `models-v1/trophy.glb` and the `processing` block of `trophy/generation.json`;
  its runtime owner is `ui/js/desktop/apps/minigolf-trophy.js`.
- Runtime owner: `ui/js/desktop/apps/minigolf-models.js`. Do not change the runtime from this directory.
- Test: `scripts/test-minigolf-models.mjs`. Browser check: `ui/desktop_minigolf_models_browser_test.go`.
- Licence: these models are **not** MIT. `ui/3d/minigolf/models-v1/NOTICE.txt` states the terms
  (the Tripo Studio terms of the generating account). The MIT licence of
  `assets/minigolf/LICENSE` does not cover them and must not be extended to them.
- Raw Tripo downloads are kept outside the repository (for example `C:\disposable\auragolf-models\raw`).

## Local Contracts
- glTF frame: Y up, metres, the base on y = 0, the smallest enclosing plan circle centred on the
  origin. `rotate` and `yaw` in `models.json` turn the raw Tripo model into the kit orientation.
- Repairs of a raw model (`scale`, `weld`, `clean`, `cut`, `bend`, `smooth`, `despike`, `chips`,
  `despeckle`, `detail`, `foliage`, `tint`) are roster keys, never hand edits of a GLB.
- The texture is not shipped: `build.py` samples it into the kit's `palette` vertex colours and
  bakes the kit's ambient occlusion, so the pack speaks the kit material contract (`aurago_kind`,
  `COLOR_0`).
- The footprint radius never exceeds the kit radius and the height stays within 1.5 times the kit
  height, so the placement rules of the courses (corridors, floor gap) stay valid.
- Budgets (checked by `scripts/test-minigolf-models.mjs`): a model stays within 10 % above its
  triangle budget; the whole pack is at most 4 MiB. The manifest must match the files (bytes,
  SHA-256, triangle count).
- Every model has a `generation.json` with its Tripo provenance (prompt, options, task and model
  IDs) and the raw SHA-256. `build.py` refuses a raw file whose SHA-256 differs.
- One text-to-3D task and one export per model. Do not re-run a task silently; record any new run
  in `generation.json`.
- Never store signed or expiring download URLs, tokens or account data in any file in the repository.
- Raw downloads are never committed. The build reads them through `--raw <dir>`.

## Work Guidance
- Rebuild the whole pack before shipping. A partial `--only` run keeps the other models' entries
  from the manifest on disk.
- Look at every rebuilt model from four sides; renders go to a scratch folder outside the repository.
- When adding a model, change the roster, `NOTICE.txt` and the test together (see the README).

## Verification
- `"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python-exit-code 1 --python <abs>/assets/minigolf/models/build.py -- --raw <raw dir> [--only id,..] [--stage analyze]`
- `node scripts/test-minigolf-models.mjs`
- `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopMinigolfModelsBrowser$' -count=1 -v`

## Child DOX Index
None.
