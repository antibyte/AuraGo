---
title: Keep the water bed visible when optional lighting stops
author: Codex
date: 2026-12-23
branch: main
cost: { minutes: 29, tokens: 316744 }
id: l-84aa5378
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/gpu-ultra.js
  - ui/js/desktop/apps/voxel-territory/gpu-raylight.js
  - ui/js/desktop/apps/voxel-territory/gpu-denoise.js
---

## Decided
Keep refraction and sky visibility independent of optional indirect lighting. A cheaper tier still needs depth below the waterline and shading under roofs. A paused pass owns a stale history even if the viewer and scene have not moved.

## Tried and ruled out
Only turning down the light in the composite would still trace and denoise the discarded samples. Skipping the whole diffuse pipeline would also remove the water bed. Shortening the filter introduced visible noise in earlier comparisons, so keep all four steps while indirect light is active and drop that effect as a unit under sustained pressure.

## Watch out
In the code: gpu-ultra.js routes the separate submerged pass to the final bounce target on wet maps. gpu-raylight.js must never read that target for other surfaces while indirect light is off. Rebind the visibility volume on same-size map changes. ray-quality.js carries restart bits across the fade boundary. Verify actual submitted pass labels as a refresh cap can hide a cost difference.
