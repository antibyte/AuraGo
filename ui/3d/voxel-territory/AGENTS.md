# Voxel Territory payloads

## Purpose

Ship the same-origin figure kit, effects, faction voices and score.

## Ownership

`kit.json` contains the indexed voxel parts. `foley/`, `music/` and `radio/`
contain Vorbis assets and their applicable credits. Authoring sources and
preparation live in `assets/voxel-territory/`.

## Local Contracts

- Figure quads encode axis, normal sign, plane, two offsets, width, height and
  palette index in that order. The runtime converts centimetres into metres.
- Keep audio filenames aligned with `audio.js` and the radio event identifiers.
  Both factions have the same call set. Ship the necessary credits with the files.
- Keep outputs local and lazily loaded. Do not add a per-app size limit.

## Work Guidance

Regenerate outputs from the source area, preserve attribution and update the
vendor manifest with `npm run build:voxel-territory`.

## Verification

Run `npm run test:voxel-territory` and `TestDesktopVoxelTerritoryBrowser` with
browser smoke enabled. Verify the complete resource pack after payload changes.

## Child DOX Index

None.
