---
title: "The island's drawn rock is not its height field: place things on surfaceAt"
author: Andreas
date: 2026-12-24
branch: sysworld-island
id: l-9efd1c61
scope: repo
status: active
src: agent
touches:
  - scripts/test-system-world-footing.mjs
  - scripts/test-system-world-sealife.mjs
  - ui/desktop_sysworld_living_browser_test.go
  - ui/js/desktop/apps/AGENTS.md
  - ui/js/desktop/apps/sysworld-hud-dock.js
  - ui/js/desktop/apps/sysworld-island-city.js
  - ui/js/desktop/apps/sysworld-isles.js
  - ui/js/desktop/apps/sysworld-materials-geometry.js
  - ui/js/desktop/apps/sysworld-materials-shaders.js
  - ui/js/desktop/apps/sysworld-nature-build.js
---

## Decided
Whatever stands or falls on the System World island asks `terrain.surfaceAt` (the highest drawn triangle per grid point, `drawnGround`). `heightAt` only decides what belongs where. Near trails, levelled places and props of the small islands the cliff displacement fades out, because the Blender props were built on the height field.

## Tried and ruled out
Lowering only the plants: the ruin's fallen drums and jetties came from Blender at height-field level and kept floating. Asking the height field for a slope limit: it does not know where the cliff mesh was moved, up to 11.7 m on the needles.

## Watch out
- Hanging plants need the real lip, so `settle` moves them inwards and drops them on narrow needles.
- An open boat whose floor lies below the waves needs its own cut in the sea (`swSeaCut`); at the quay only the gondolas do.
- A cloth roof with a lining may only billow upwards. When it dips below its own shadow caster, a dark disc wanders over it.
- Round floors come as rings: paving is laid from above in `prepare`, or the slabs squeeze towards the middle with a seam.
- `scripts/test-system-world-*.mjs` has over fifty files. Check that a name is free before writing a new one.
