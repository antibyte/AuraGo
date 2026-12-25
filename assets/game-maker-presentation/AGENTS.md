# Game Maker presentation production

- Original code is MIT. Verify each audio source as CC0 on its own page.
  `sources/sources.json` locks authors, URLs, original and excerpt/member
  SHA-256 values. `acquire.py` verifies local inputs and fetches missing
  originals. Reuse shared recordings from `../voxel-territory/foley/source`
  by hash. Keep authoring inputs out of runtime data.
- `catalog.py` owns stable IDs, tags and categories. `sound_design.py` defines
  layers and levels. `mastering.py` renders PCM16 at 48 kHz with short fades
  on mono one-shots and one-second equal-power overlaps on stereo loops.
  `build.py` writes WAVs, credits and manifests. Bump changed audio separately
  from effects and synchronize the catalog and Go pack version.
- Rebuild JavaScript with `node scripts/build-game-maker-presentation.js`.
  Pinned Three Water has one documented build-time patch exposing its
  render target disposal.
- The game owns update/render timing. Helpers must never add their own timers
  or animation loops. Reset clears particles, decals and voices; dispose
  restores host materials and releases GPU/audio resources. Exclude HUD filters.
- Limits: 64 MiB additional uncompressed runtime, 4,000 3D particles, 1,500 2D
  particles, 96 decals, 32 voices and four ambience layers. Import only selected
  IDs/dependencies through the existing atomic publication transaction.
- Verify exact output with `python -X utf8 assets/game-maker-presentation/build.py --check`.
  Run `TestPresentation*` with `GAMEMAKER_PRESENTATION_BROWSER=1` and
  `TestNightlyExportBrowser` with `GAMEMAKER_NIGHTLY_BROWSER=1`. Review the
  actual images and audio, including onset, relative loudness and loop joins.
