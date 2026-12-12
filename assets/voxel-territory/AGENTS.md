# Voxel Territory authoring

## Purpose

Maintain offline source material and reproducible preparation for the original game.

## Ownership

- `figures.py` generates the figure kit in Blender. It also supports an editable review scene.
- `foley/`, `radio/` and `music/` own effect sources, synthetic voice preparation,
  the YuE2 title master and sample-based result cues. Keep their source records and credits
  with their preparation scripts. Payloads live under `ui/3d/voxel-territory/`.

## Local Contracts

- Author in centimetres, +Y up, −Z forward. Keep one-centimetre faces and gloves,
  two-centimetre clothing and indexed palette slots in sync with `units.js`.
- Use original visual designs and CC0 effect recordings. Preserve the licenses of
  recorded instruments, room response and voice sources. Never package voice models,
  authoring environments or game data from another title.
- Keep the complete local YuE2 Studio take for the menu. `music/title.json` records
  the ABC score, request and master hash. Allow time beyond the written ending
  and verify the full coda before looping. Ship only the mastered Ogg in the UI.

## Work Guidance

Run Blender in background mode with `--factory-startup --python-exit-code 1 --python assets/voxel-territory/figures.py`.
Use `-- --review` only with an existing ignored `disposable/_vt` directory. Run the
audio preparation and verification described in each source area when changing audio.

## Verification

Append `-- --check` to the Blender invocation for a byte comparison. Rebuild with
`npm run build:voxel-territory` and verify with `npm run test:voxel-territory`.
Review the five roles and both teams at game scale.

## Child DOX Index

None.
