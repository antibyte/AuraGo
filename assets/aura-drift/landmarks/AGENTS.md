# Aura Drift landmarks and giant spider kit

## Purpose
Own the VARCO-generated landmark models and the giant spider for Aura Drift: roster, Blender
build scripts, spider rig and provenance. The humans' guide is [`README.md`](README.md).

## Ownership
- Authoring: this directory. `landmarks.json` is the roster (biome to landmark, sizes, budgets).
  `build.py` builds the six landmarks, `repairs.py` holds per-model mesh repairs (the sea serpent's
  second jaw), `common.py` holds the shared Blender helpers, and `spider_rig.py` rigs, skins and
  animates the spider. Each model has `<id>/reference-prompt.txt`, `<id>/reference.webp` and
  `<id>/generation.json`; the spider's rig output is `spider/rig.json`.
- Runtime payload: `ui/3d/aura-drift/landmarks-v1/` (six landmark GLBs, `spider.glb`,
  `manifest.json`, `NOTICE.txt`). Its contract is [`ui/3d/aura-drift/landmarks-v1/AGENTS.md`](../../../ui/3d/aura-drift/landmarks-v1/AGENTS.md).
  The GLBs and the manifest are written only by these scripts; the notice is maintained by hand.
- Runtime owners: `ui/js/desktop/apps/aura-drift-landmarks.js` (placement, loading, motion) and
  `ui/js/desktop/apps/aura-drift-spider.js` (rendering). The simulation of the spider is in
  `aura-drift-features.js`. Do not change the runtime from this directory.
- Test: `scripts/test-aura-drift-landmarks.mjs`. Browser check: `ui/desktop_aura_drift_landmarks_browser_test.go`.
- Licence: these models are **not** MIT. `ui/3d/aura-drift/landmarks-v1/NOTICE.txt` states the terms
  (VARCO PRIVATE visibility plus the Codex CLI image terms). The MIT licence of
  `ui/3d/aura-drift/v1/LICENSE.txt` does not cover them and must not be extended to them.
- Raw VARCO downloads are kept outside the repository (for example `C:\disposable\aura-drift-decor\varco\out`).

## Local Contracts
- glTF frame: Y up, metres at real size. Landmarks have their origin at the ground centre of the
  footprint and the front along +X (`yaw` in `landmarks.json` turns the raw VARCO front to +X).
- The spider has its origin at the body centre, with its front along +X and a 20 m leg span.
- Node names: `landmark-<id>` for each landmark. The spider has an armature with the root node
  `spider`, one skinned mesh, at most four joint influences per vertex (`JOINTS_0` only), and exactly
  three animations named `walk` (in place, walking toward +X), `idle` (loop) and `rear`
  (one-shot threat that ends in the idle pose). `walk` runs at 5 m/s at timeScale 1.
- Landmarks are static: one mesh, one material, WebP base colour, no skin and no animation. The
  `bob` and `breathe` motions are runtime effects, declared in `landmarks.json`.
- Budgets (checked by `scripts/test-aura-drift-landmarks.mjs`): each landmark at most 16 000
  triangles and 1.3 MiB; the spider at most 26 000 triangles and 2.2 MiB; the whole pack at most
  12 MiB. The manifest must match the files (bytes, SHA-256, triangle count).
- The manifest lists exactly the six landmarks (the biome roster), no decor and the spider. Glacier
  and metro have no landmark. There is no cocoon decor and no snowman, lucky cat or cocoon car.
- Every model has a `generation.json` with its Codex and VARCO provenance, its options, points
  and the raw SHA-256. `build.py` refuses a raw file whose SHA-256 differs from `generation.json`.
- One VARCO `run_flow` per Codex reference job, PRIVATE visibility, with the options recorded in
  `generation.json`. Do not re-run a flow silently; record any new run.
- Never store signed or expiring download URLs, tokens or account data in any file in the repository.
- Raw downloads are never committed. The build reads them through `--raw <dir>`.
- Spider timing and gait constants live at the top of `spider_rig.py`. A change there must be
  followed by a rebuild of `spider.glb`, `rig.json` and the manifest, and a test run.

## Work Guidance
- Rebuild the spider first, then `build.py`. Always rebuild the whole pack before shipping; a partial
  run leaves a partial manifest.
- Check every rebuilt model with its `--review` renders, and check the spider's leg labels before
  trusting the rig. Renders go to a scratch folder outside the repository.
- When adding a landmark, change the roster, the runtime table, the test and `NOTICE.txt` together
  (see the README for the steps).
- Keep `README.md` and `AGENTS.md` in step with `landmarks.json` and the test budgets.

## Verification
- Spider: `"D:\Blender 5.2\blender.exe" --background --factory-startup --python-exit-code 1 --python <abs>/assets/aura-drift/landmarks/spider_rig.py -- --raw <raw dir> [--review <dir>]`
- Landmarks: `"D:\Blender 5.2\blender.exe" --background --factory-startup --python-exit-code 1 --python <abs>/assets/aura-drift/landmarks/build.py -- --raw <raw dir> [--only id,..] [--review <dir>]`
  (`-- --manifest-only` rewrites only the manifest.)
- `node scripts/test-aura-drift-landmarks.mjs` (full pack contract and simulation); `--sim-only` skips the pack contract while the pack is being built.
- `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopAuraDriftLandmarksBrowser$' -count=1 -v`

## Child DOX Index
None.
