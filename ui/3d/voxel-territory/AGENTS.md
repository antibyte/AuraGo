# Voxel Territory payloads

## Purpose

Ship the same-origin figure kit, printed artwork, effects, faction and wounded voices and score.

## Ownership

`kit.json` contains the indexed voxel parts. `foley/`, `music/` and `radio/`
contain Vorbis assets and their applicable credits. `pain/` ships ten mono
Ogg Opus takes (32 kbit/s VBR) and their credit. Source records and preparation
live in `assets/voxel-territory/`.

## Local Contracts

- Figure quads encode axis, normal sign, plane, two offsets, width, height and
  palette index in that order. The runtime converts centimetres into metres.
- `posters.webp` is the 1536 × 1024 sRGB poster atlas from the authoring area.
  Preserve its 3 × 2 layout for the UVs in `inscriptions.js` and its digest in
  the runtime manifest. The same module paints site-specific enamel plates.
- Keep audio filenames aligned with `audio.js` and the radio event identifiers.
  Both factions have the same call set. Keep `pain/1.ogg` through `pain/10.ogg`
  available on demand to both teams. Ship the necessary credits with the files.
- The 201-second `music/theme.ogg` includes the entire YuE2 Studio performance
  and a short pause. Verify the last accent, quiet tail and repeat in the browser.
- Keep outputs local and lazily loaded. Do not add a per-app size limit.

## Work Guidance

Regenerate outputs from the source area, preserve attribution and update the
vendor manifest with `npm run build:voxel-territory`.

## Verification

Run `npm run test:voxel-territory` and `TestDesktopVoxelTerritoryBrowser` with
browser smoke enabled. Verify the complete resource pack after payload changes.

## Child DOX Index

None.
