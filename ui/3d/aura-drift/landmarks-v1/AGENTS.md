# Aura Drift landmark pack

## Purpose

Static landmark GLBs and the giant spider's animated GLB for the Desktop Aura Drift races.

## Ownership

- The pack holds six landmark GLBs (`<id>.glb`, one per biome), `spider.glb`, `manifest.json`
  and `NOTICE.txt`.
- Writers: `assets/aura-drift/landmarks/build.py` (landmarks and `manifest.json`) and
  `assets/aura-drift/landmarks/spider_rig.py` (the spider). The authoring guide is
  `assets/aura-drift/landmarks/README.md`.
- `NOTICE.txt` is maintained by hand. The models are not MIT; `../v1/LICENSE.txt` does not apply.
- Runtime owners: `ui/js/desktop/apps/aura-drift-landmarks.js` and
  `ui/js/desktop/apps/aura-drift-spider.js`.

## Local Contracts

- Never edit a GLB or `manifest.json` by hand. Rebuild with the scripts above; the manifest holds
  the bytes, SHA-256 and triangle count of every file, and the test compares them.
- Landmarks: static, one mesh, one material. The spider: one skinned mesh, root node `spider`,
  clips `walk`, `idle` and `rear` only.
- Budgets: landmark 16 000 triangles and 1.3 MiB; spider 26 000 triangles and 2.2 MiB; pack 12 MiB.
- Each file has a `generation.json` in `assets/aura-drift/landmarks/<id>/` with its provenance.
- No downloads, signed URLs or raw VARCO files in this folder.

## Work Guidance

Rebuild the whole pack together and run `node scripts/test-aura-drift-landmarks.mjs` afterwards.
Commit the pack together with the scripts and roster that produced it.

## Verification

`node scripts/test-aura-drift-landmarks.mjs` and
`$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test ./ui -run '^TestDesktopAuraDriftLandmarksBrowser$' -count=1 -v`.

## Child DOX Index

None.
