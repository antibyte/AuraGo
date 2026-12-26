# AuraGo game presentation

`aurago-effects` 1.0.0 contains 44 effects and eight atmospheres.
`aurago-sounds` 1.1.0 contains 78 mono cues and 12 stereo loops, all local
48 kHz PCM16 WAVs. The 40 original IDs have new mixes. The 50 additions
include 30 gameplay sounds and 20 interface cues. Original code is MIT.
Audio sources are CC0. See [the source lock](sources/sources.json) and each
asset's manifest for authors, licenses, checksums and processing.
Production inputs stay out of exported games.

In Studio, select audio in the asset browser and filter by category or search
for an ID such as `ui-toggle-on`, `dice-roll` or `bow-shot`. Preview a sound
and select it for the next job. Studio supports up to 40 sound bindings.

## Agent workflow

Use `game_maker_asset` with `search_assets` and `asset_kind: "effect"` or
`"audio"`, then inspect the selected IDs with `describe_asset`. Import only
the required assets (1–64 exact IDs per call). For example:

```json
{
  "operation": "import_pack",
  "pack_id": "aurago-sounds",
  "asset_ids": ["step-grass", "bow-shot", "arrow-hit", "ui-confirm"]
}
```

Use the returned local paths in your game. Imports are atomic and carry the
selected WAVs, metadata and license. Existing 1.0.0 project copies remain
intact. To adopt a new mix in an existing game, import the ID again and
update the game's path to the new copy. Games using the optional presentation
controller can use the generated `src/presentation.json` and the hooks below.

## Custom game hooks

```js
import config from './presentation.json';
import {createPresentation, createThreeAdapter} from '../vendor/aurago-effects-3d-1.js';
const fx = createPresentation({config, root,
  adapter: createThreeAdapter({scene, camera, renderer, sun, ambient})});
const removeGround = fx.registerSurface(ground, {kind: 'ground'});
const removeRoof = fx.registerSurface(roof, {kind: 'roof'});
// In the existing game loop, dt is seconds:
fx.audio.listener(camera.position.toArray(), camera.getWorldDirection(direction).toArray());
fx.update(dt);
fx.render();
// Only in the actual ray/contact callback, with a world-space surface normal:
fx.event('hit', hit.point.toArray(), worldNormal.toArray(), 'metal');
// On lifecycle transitions:
fx.setPaused(true);
fx.reset();
// On disposal:
removeGround(); removeRoof(); fx.dispose();
```

For 2D, import `createPhaserAdapter` from `aurago-effects-2d-1.js`, pass
`{scene: this, view: 'side'}` or `view: 'top'`, and call `update(dt)` from the
existing scene update. Phaser renders normally. Mark screen-fixed HUD roots with
`setScrollFactor(0).setData('auragoHUD', true)`; choose their depth independently.
Legacy screen-fixed objects at depth >=1000 remain compatible. World objects may
use any depth, including their world Y for sorting. Set `auragoHUD` to `false` to
keep an otherwise HUD-like fixed object in the filtered world camera;
3D HUD stays in DOM. Canvas mode reports its shader fallbacks.

`set(id, params)` configures an imported continuous effect; point emitters such
as fire or engine trails require `position`. `emit(id, {position, normal})`
triggers a burst. `applyObject(object, 'hologram'|'dissolve'|'hit-flash')` returns
a release callback. `setEnvironment(id)` replaces active atmosphere components.
Positions use world pixels in 2D and metres in 3D. `describe_asset` supplies
supported default parameters. Ground/roof meshes must have current transforms.
In 2D, water width/depth and its default vertical offset are viewport percentages;
an explicit position anchors the water in world pixels. In 3D they are metres.

Audio starts after a real interaction. `audio.play(id, {position})` supports
spatial sources; `audio.stop(id)` stops a continuous source. `setRoom` accepts
`outside`, `small-room`, `hall`. `setMuted` and `setVolume` control the shared
mixer. Generated music can use `audio.context` after unlock and connect through
`audio.connectMusic(node)`; disconnect it during game teardown.

Day/night defaults to 480 game seconds; `set('day-night', {fixed:true,hour:22})`
fixes the hour. Pause freezes simulation. Low/medium/high/auto bound particles,
decals, render resolution, reflections and postprocessing. Auto changes only
after sustained load. No controller creates a second frame loop. Blood can be
disabled with `setBlood(false)`; Reduced Motion limits flashes/distortion.

## Reproduce and verify

Production requires Python with NumPy, FFmpeg and the repository's pinned Node
dependencies. The checked-in mixes were built with NumPy 2.5.4 and FFmpeg 8.1.1.
The acquisition script verifies local files and checks CC0 pages and hashes
when fetching missing originals. Normal rebuilds are offline.

```text
python -X utf8 assets/game-maker-presentation/acquire.py
python -X utf8 assets/game-maker-presentation/build.py --check
node scripts/build-game-maker-presentation.js --check
go test ./internal/gamemaker
```

Remove `--check` to regenerate. The JS build pins Three.js 0.187.0 and exposes
Water's render-target disposal with a checked build-time patch. Tests validate
all WAV formats, peaks, hashes and total uncompressed runtime against 64 MiB.

Set `GAMEMAKER_PRESENTATION_BROWSER=1` for actual Chrome scenes and Studio.
`GAMEMAKER_PRESENTATION_GALLERY=1` additionally captures every effect in both
engines. `GAMEMAKER_NIGHTLY_BROWSER=1` exercises 2D and 3D exports.
Screenshots and metrics go to ignored `reports/`. Review actual playback for
relative level, loop seams and response time.
