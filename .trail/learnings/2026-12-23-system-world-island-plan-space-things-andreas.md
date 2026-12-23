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
---

## Decided
- The city keeps a flat plan space for simulation, walking and tests; `sysworld-land.js` maps it onto the island and `sysworld-land-view.js` patches three's shader chunks. Anything drawn outside those chunks must use `LAND_MV`, or be marked as world space.
- Things that belong on a building (lantern, steam, sign) use `standPoint()`, the JS twin of the shader's `landStand`: x and z follow the bend at the point itself, only the ground height comes from the building's origin. Turning and scaling the offset around the origin looks right near the centre and is off by a metre at the edge.
- The arrival picture leaves only after the last `compileObjects`; earlier the first frames stood still for seconds behind a finished-looking bar.
- Every file goes through the island's `fetchAs` / `resourceURL(file)`.

## Tried and ruled out
- `resourceURL('/') + file` as a base address: in the desktop the helper appends `?v=…`, so the joined address is broken and the island never loads. The survey tool did not show it because it passed addresses through unchanged; it now adds a version as well.

## Watch out
- In survey scenes feed states with `city.setData([...], [])`. `city.update()` is the time step; calling it with data makes the picture black.
- Only one survey run at a time (shared Chrome and lock). A killed run leaves its lock directory behind.
- After any change to a `sysworld-*.js` module run `node scripts/build-system-world.js`; the desktop loads the bundle, not the modules.
