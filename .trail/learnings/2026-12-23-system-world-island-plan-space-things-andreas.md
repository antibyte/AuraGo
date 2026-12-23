---
title: "System World island: plan space, things on buildings, versioned file addresses"
author: Andreas
date: 2026-12-23
branch: sysworld-island
id: l-d23f48b6
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/sysworld-land.js
  - ui/js/desktop/apps/sysworld-land-view.js
  - ui/js/desktop/apps/sysworld-island-city.js
  - ui/js/desktop/apps/sysworld-nature-markers.js
  - scripts/system-world-survey.mjs
  - ui/js/desktop/apps/sysworld-scene.js
  - scripts/system-world-budget.json
---

## Decided
- The city keeps a flat plan space for simulation, walking and tests; `sysworld-land.js` maps it onto the island and `sysworld-land-view.js` patches three's shader chunks. Anything drawn outside those chunks must use `LAND_MV`, or be marked as world space.
- Things that belong on a building (lantern, steam, sign) use `standPoint()`, the JS twin of the shader's `landStand`: x and z follow the bend at the point itself, only the ground height comes from the building's origin. Turning and scaling the offset around the origin looks right near the centre and is off by a metre at the edge.
- The arrival picture leaves only after the last `compileObjects`; earlier the first frames stood still for seconds behind a finished-looking bar.
- Every file goes through the island's `fetchAs` / `resourceURL(file)`.
- The opening of System World is judged in the real desktop window, as a series of pictures from the click to the end of the flight. Reason: the picture tool waits until everything has arrived, so three faults stayed unseen for days: files that never loaded, an island without plants for ten seconds, and a sky in the wrong light.
- The arrival screen waits for the gardens, at most 20 seconds after the city stands. The planting runs beside the residents, so the wait costs almost nothing (16.0 s instead of 15.7 s until the island is shown).
- The visitor's stored time of day applies at once before the first drawn frame; later changes glide.
- The opening flight runs without the interface, which fades in at its end or with the first input.

## Tried and ruled out
- `resourceURL('/') + file` as a base address: in the desktop the helper appends `?v=…`, so the joined address is broken and the island never loads. The survey tool did not show it because it passed addresses through unchanged; it now adds a version as well.
- Starting the planting after the first drawn frame to show the city earlier: the live picture then stands bare behind a planted arrival picture.
- Setting frame-time limits from one run while other programs work: the same view gave 14.7 and 21.9 ms. The limits are the smaller median of two runs, because another program only ever adds time.

## Watch out
- In survey scenes feed states with `city.setData([...], [])`. `city.update()` is the time step; calling it with data makes the picture black.
- Only one survey run at a time (shared Chrome and lock). A killed run leaves its lock directory behind.
- After any change to a `sysworld-*.js` module run `node scripts/build-system-world.js`; the desktop loads the bundle, not the modules.
- Rain on pale paving looks like snow as soon as low reflection rays only see the sky. The ground needs a stand-in for houses and trees along the horizon.
- The patience of 20 seconds can run out on a machine without a graphics card; the browser check that the island is planted then fails although the app behaves as intended. That check runs only with AURAGO_SYSTEM_WORLD_MATRIX=1, which GitHub does not set.

In the code: GARDEN_PATIENCE_MS and setEnvironment in ui/js/desktop/apps/sysworld-scene.js, choose() in sysworld-nature.js, arrival() in sysworld-hud-quiet.js, GROUND_AO in sysworld-city-ground-shaders.js, scripts/system-world-budget.json.
