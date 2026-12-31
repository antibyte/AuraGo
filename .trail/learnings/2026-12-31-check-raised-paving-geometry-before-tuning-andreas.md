---
title: Check raised paving geometry before tuning shadow filters for dark streaks
author: Andreas
date: 2026-12-31
branch: main
cost: { minutes: 27, tokens: 338120 }
id: l-4383ed95
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/scenery.js
  - ui/js/desktop/apps/voxel-territory/gpu-surfaces.js
---

## Decided
Keep paving detail in the ground material. Rendering the same tower in snow without the 1,750 raised ground patches removed the dark hairlines at grazing angles.

## Tried and ruled out
Filtering sunlight alone left the lines in place. Compare the same camera and seed with and without the thin geometry before adding more shadow samples.

## Watch out
The former patches used three random draws per iteration after picking a position. Keep the sequence in ui/js/desktop/apps/voxel-territory/scenery.js (town) so the verge plants do not move.
