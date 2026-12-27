---
title: Keep full tracing opt-in and compile water separately for a reliable first launch
author: Andreas
date: 2026-12-27
branch: main
id: l-2da3ceb5
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/gpu-raylight.js
  - ui/js/desktop/apps/voxel-territory/gpu-ultra.js
  - ui/js/desktop/apps/voxel-territory/graphics.js
  - ui/js/desktop/apps/voxel-territory/panels.js
  - ui/js/desktop/apps/voxel-territory/screen.js
  - ui/js/desktop/apps/voxel-territory/webgpu.js
  - ui/desktop_voxel_territory_browser_test.go
---

## Decided

Keep full ray tracing opt-in even on a fast adapter. Unchecking the box must stop RT4 immediately, including when its shaders are already cached. Preserve the underlying classic quality so a player can return to Automatic. Smooth the resolved scene before applying neutral ink, so the print pattern itself keeps its shape.

## Tried and ruled out

Dropping the sparse variant alone still took the diffuse pipeline over the ten-second preparation budget on a cold driver. Compiling refraction inside the staggered indirect-light loop duplicated expensive ray paths. Using the separate submerged entry point keeps water at full resolution and lets both pipelines compile within the budget.

## Watch out

On maps with water the two passes must write complementary pixels to the same raw target before filtering. The negative distance keeps refraction out of the diffuse filter. Check the first launch on a fresh browser profile as well as a saved RT4 profile. A warmed shader cache can mask the first-launch failure.

In the code: ui/js/desktop/apps/voxel-territory/gpu-raylight.js, ui/js/desktop/apps/voxel-territory/gpu-ultra.js, ui/js/desktop/apps/voxel-territory/graphics.js and ui/desktop_voxel_territory_browser_test.go.
