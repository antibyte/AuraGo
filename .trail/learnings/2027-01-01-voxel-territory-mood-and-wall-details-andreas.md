---
title: "Voxel Territory mood and wall details are drawn only, and the print must give shadows back"
author: Andreas
date: 2027-01-01
branch: vt-look
id: l-bd20ae1a
scope: repo
status: active
src: agent
touches:
  - documentation/voxel-territory.md
  - ui/js/desktop/apps/voxel-territory/AGENTS.md
  - ui/js/desktop/apps/voxel-territory/gpu-batches.js
  - ui/js/desktop/apps/voxel-territory/gpu-common.js
  - ui/js/desktop/apps/voxel-territory/gpu-compose.js
  - ui/js/desktop/apps/voxel-territory/gpu-rays.js
  - ui/js/desktop/apps/voxel-territory/gpu-surfaces.js
  - ui/js/desktop/apps/voxel-territory/gpu-ultra.js
  - ui/js/desktop/apps/voxel-territory/outskirts.js
  - ui/js/desktop/apps/voxel-territory/postprocess.js
---

## Decided
Give each map its own sky, haze and colour print in `mood.js`, read by the classic WebGPU path (`Frame.mood`) and by WebGL 2 (sky dome, grading pass). Add map details in `dressing.js` and `birds.js` as drawing only: no collision, so bots, balance and the multiplayer version stay the same.
In WebGL 2 draw the sky dome after the solid town, on the far plane. Drawn first it cost a full screen of clouds behind the houses. The richer sky then ran as fast as the old one, and faster on the Normal level.

## Tried and ruled out
A contrast curve alone made the street 10 to 30 percent darker at the 10th and 30th brightness percentile. Soldiers stand in those shadows. A lower film exponent returns that light and keeps the look.
Pale distant hills in front of a darker sky looked like hanging stalactites on the rain and foundry maps. Haze has to climb the sky past the hills.
A net on the harbour walls read as an abacus. Small objects need a clear outline at this voxel size.

## Watch out
`queue.onSubmittedWorkDone()` does not wait for a WebGL frame. Read one pixel back before taking the time. Measure old and new by turns: two runs of the same build differ by up to 10 percent on WebGPU and more on WebGL.
The skyline test in `scripts/test-voxel-territory-presentation.mjs` does not see lit boxes. A lamp must not be the only link between a post and its cap.
