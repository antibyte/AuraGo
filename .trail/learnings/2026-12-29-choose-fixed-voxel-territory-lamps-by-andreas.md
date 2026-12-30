---
title: Choose fixed Voxel Territory lamps by the illuminated surface
author: Andreas
date: 2026-12-29
branch: main
cost: { minutes: 125, tokens: 1416166 }
id: l-22742200
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/scene.js
  - ui/js/desktop/apps/voxel-territory/gpu-common.js
  - ui/js/desktop/apps/voxel-territory/surface-light.js
  - ui/js/desktop/apps/voxel-territory/underground.js
  - scripts/test-voxel-territory-fixtures.mjs
---

## Decided
Select fixed lights by the surface they reach. In Hafenfeuer, looking at the port office lamp, moving ten centimetres across the old fourth-place cutoff changed the brightness of a brick patch by about 104 levels on WebGPU. The bulb and halo were visible all along. With the surface lookup the change was below one level on both classic renderers.

## Tried and ruled out
We reproduced it with ray tracing off in both APIs. A camera fade or more nearest lights would move or soften the transition but still make an intact wall depend on the observer. Keep the bounded moving lights for flashes and fires.

## Watch out
A lost circuit must invalidate the visible light on the same frame, including after a quality switch. Classify street versus vault at the receiving point. The torch clock is independent of the cached list.

In the code: ui/js/desktop/apps/voxel-territory/fixture-grid.js and scene.js. Recheck with the eye at (31.95, 2.1, -1.74) then (31.95, 2.1, -1.84), looking at (31.95, 2.55, -13.6).
