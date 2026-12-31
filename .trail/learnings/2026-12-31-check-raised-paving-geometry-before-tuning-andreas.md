---
title: Check raised paving geometry before tuning shadow filters for dark streaks
author: Andreas
date: 2026-12-31
branch: main
cost: { minutes: 57, tokens: 727726 }
id: l-4383ed95
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/scenery.js
  - ui/js/desktop/apps/voxel-territory/gpu-surfaces.js
  - README.md
  - scripts/AGENTS.md
  - scripts/test-voxel-territory-rendering.mjs
  - ui/js/desktop/apps/voxel-territory/AGENTS.md
  - ui/js/desktop/apps/voxel-territory/fires.js
  - ui/js/desktop/apps/voxel-territory/flame-shader.js
  - ui/js/desktop/apps/voxel-territory/gpu-batches.js
  - ui/js/desktop/apps/voxel-territory/gpu-mist.js
---

## Decided
Keep paving detail in the ground material. Rendering the same tower in snow without the 1,750 raised ground patches removed the dark hairlines at grazing angles.
Stop the radial warp when a blast cools in ui/js/desktop/apps/voxel-territory/gpu-mist.js. Test the smoke silhouette at 1.3 and 2.2 seconds with a fixed camera. Unequal sheared billows can reuse existing turbulence without increasing the volume budget.

## Tried and ruled out
Filtering sunlight alone left the lines in place. Compare the same camera and seed with and without the thin geometry before adding more shadow samples.
The initial flame looked right while a late frame showed streaks converging on one point. The expanding fireball kept stretching its texture long after its heat had faded.

## Watch out
The former patches used three random draws per iteration after picking a position. Keep the sequence in ui/js/desktop/apps/voxel-territory/scenery.js (town) so the verge plants do not move.
In ui/js/desktop/apps/voxel-territory/gpu-smoke.js keep the camera, light grid and projected shadow on the same density function. A smoke grenade needs a dense central screen even when the upper edge drifts.
