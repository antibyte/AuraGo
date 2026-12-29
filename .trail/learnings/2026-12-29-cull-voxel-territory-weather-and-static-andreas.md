---
title: Cull Voxel Territory weather and static batches before reducing group size
author: Andreas
date: 2026-12-29
branch: main
cost: { minutes: 30, tokens: 25761 }
id: l-fe20986f
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/scene.js
  - ui/js/desktop/apps/voxel-territory/gpu-batches.js
  - ui/js/desktop/apps/voxel-territory/webgpu.js
  - ui/js/desktop/apps/voxel-territory/millrace.js
  - ui/js/desktop/apps/voxel-territory/scenery.js
  - scripts/test-voxel-territory-rendering.mjs
---

## Decided

Reject hidden rain before roof lookups and packing. In WebGPU, tighten visibility for long static world batches and individual transparent instances, keeping sun visibility independent of camera visibility.

## Tried and ruled out

Splitting the world into 12 m groups instead of 20 m groups increased draw calls and GPU time on the Frostpass approach. Keep the larger groups and test their boxes after the sphere check.

## Watch out

Compare the same adapter, camera path and frame sequence. Warm the pipelines before timing. Use the same frozen match when comparing images, including turns and zoom at a fixed simulation time.
