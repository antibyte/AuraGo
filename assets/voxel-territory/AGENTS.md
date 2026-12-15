# Voxel Territory authoring

## Purpose

Maintain offline source material and reproducible preparation for the original game.

## Ownership

- `posters.png` is the original OpenAI ImageGen master for six fictional wartime
  posters, arranged in two rows of three 512 px squares. The themes of factory
  work, discretion and civilian service draw on the US National Archives
  [Powers of Persuasion](https://www.archives.gov/exhibits/powers-of-persuasion) exhibit.
  The illustrations and printed wear were created for this game.
- `figures.py` generates the figure kit in Blender. It also supports an editable review scene.
- `foley/`, `radio/` and `music/` own effect sources, synthetic voice preparation,
  the YuE2 title master and sample-based result cues. Keep their source records and credits
  with their preparation scripts. Payloads live under `ui/3d/voxel-territory/`.

## Local Contracts

- Author in centimetres, +Y up, −Z forward. Keep one-centimetre faces and gloves,
  two-centimetre clothing and indexed palette slots in sync with `units.js`.
- `pain/` owns ten original, creator-supplied vocal takes separately from CC0
  effects. Keep the WAVs external. Record their hashes, individual gain trims,
  durations and encoded hashes in `pain/manifest.json`.
- Use original visual designs and CC0 Foley recordings. Preserve the licenses of
  recorded instruments, room response and voice sources. Never package voice models,
  authoring environments or game data from another title.
- Keep the complete local YuE2 Studio take for the menu. `music/title.json` records
  the ABC score, request and master hash. Allow time beyond the written ending
  and verify the full coda before looping. Ship only the mastered Ogg in the UI.

## Work Guidance

Run `node assets/voxel-territory/pain/prepare.mjs <wav-folder>` with FFmpeg
and FFprobe 8.1.1 for `pain_1.wav` through `pain_10.wav`. Append `--check`
for a read-only comparison. Keep complete takes, short edge fades and the
level difference between breaths and louder cries.

Run Blender in background mode with `--factory-startup --python-exit-code 1 --python assets/voxel-territory/figures.py`.
Use `-- --review` only with an existing ignored `disposable/_vt` directory. Run the
audio preparation and verification described in each source area when changing audio.

Keep the original paper texture and tile order. Encode the runtime poster atlas with
`ffmpeg -i assets/voxel-territory/posters.png -c:v libwebp -quality 91 -compression_level 6 ui/3d/voxel-territory/posters.webp`.

## Verification

Append `-- --check` to the Blender invocation for a byte comparison. Rebuild with
`npm run build:voxel-territory` and verify with `npm run test:voxel-territory`.
Review the five roles and both teams at game scale.

## Child DOX Index

None.
