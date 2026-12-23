---
title: Light smoke from the folds that the viewer can see
author: Codex
date: 2026-12-23
branch: main
cost: { minutes: 30, tokens: 45369 }
id: l-10824ffa
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/gpu-smoke.js
---

## Decided
In a backlit smoke screen, let the same rising folds determine where light enters and what the viewer sees. Sample incident light on the small per-cloud grid so an opaque centre and delicate wisps can coexist without a second full screen march.

## Tried and ruled out
The original full-resolution camera samples already had turbulent edges. A fixed backlit view still showed a smooth dark sphere because the cloud obstructed its own sunlight as a solid ellipsoid. A higher camera sample count cannot change that shadow.

## Watch out
In the code: gpu-smoke.js shares plume and smokeShape across the light grid, camera ray and ground shadow. Preserve the density and lighting transition when the blast cools. Compare a backlit screen at ten metres, the view inside it and a night scene. Test reduced motion as well as a moving clock.
