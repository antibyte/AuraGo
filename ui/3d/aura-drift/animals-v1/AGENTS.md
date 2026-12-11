# Aura Drift animal pack

## Purpose

Rigged, animated GLBs of the five animals that cross the road in the Desktop Aura Drift races.

## Ownership

- The pack holds five GLBs (`cow.glb`, `sheep.glb`, `llama.glb`, `penguin.glb`, `crab.glb`),
  `manifest.json` and `NOTICE.txt`.
- Writer: `assets/aura-drift/animals/build.py` (GLBs and `manifest.json`). The authoring guide is
  `assets/aura-drift/animals/README.md`.
- `NOTICE.txt` is maintained by hand. The models are not MIT; `../v1/LICENSE.txt` does not apply.
- Runtime owners: `ui/js/desktop/apps/aura-drift-assets.js` (loading, templates),
  `ui/js/desktop/apps/aura-drift-animals.js` (instances, clips) and
  `ui/js/desktop/apps/aura-drift-actors.js` (placement, modes).

## Local Contracts

- Never edit a GLB or `manifest.json` by hand. Rebuild with the script above; the manifest holds the
  bytes, SHA-256 and triangle count of every file, and the test compares them.
- Every animal: one skinned mesh, at most four joint influences per vertex (`JOINTS_0` only), and
  exactly the clips `idle`, `walk`, `trot` and `flail`. `walk` and `trot` carry their ground speed in
  m/s in the manifest.
- glTF frame: Y up, metres at game size, front along +X, footprint centred on the origin, standing
  on y = 0.
- Budgets: animal 8 000 triangles and 0.45 MiB; pack 2.5 MiB.
- Each animal has a `generation.json` in `assets/aura-drift/animals/<id>/` with its provenance.
- No downloads, signed URLs or raw Tripo files in this folder.

## Work Guidance

Rebuild the whole pack together and run `node scripts/test-aura-drift-animals.mjs` afterwards.
Commit the pack together with the script and roster that produced it.

## Verification

`node scripts/test-aura-drift-animals.mjs` and
`$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopAuraDriftAnimalsBrowser$' -count=1 -v`.

## Child DOX Index

None.
