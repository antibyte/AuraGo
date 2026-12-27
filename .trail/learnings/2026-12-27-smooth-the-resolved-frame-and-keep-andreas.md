---
title: Smooth the resolved frame and keep strokes local
author: Andreas
date: 2026-12-27
branch: main
id: l-0fcacdd5
scope: repo
status: active
src: agent
touches:
  - documentation/voxel-territory.md
  - ui/desktop_voxel_territory_browser_test.go
  - ui/js/desktop/apps/voxel-territory/AGENTS.md
  - ui/js/desktop/apps/voxel-territory/comic.js
  - ui/js/desktop/apps/voxel-territory/panels.js
  - ui/js/desktop/apps/voxel-territory/scene.js
  - ui/js/desktop/apps/voxel-territory/store.js
  - ui/js/desktop/apps/voxel-territory/webgpu.js
  - ui/js/vendor/voxel-territory/game.esm.js
  - ui/js/vendor/voxel-territory/manifest.json
---

## Decided
Smooth Voxel Territory edges in display space. Use the resolved browser back buffer on WebGL and the final composited image, including hands, on WebGPU. Keep the pass outside ray-tracing history.

## Tried and ruled out
Reusing the comic render target lost browser MSAA and interpolated the sRGB source in linear light. Highlights bled onto dark edges. A longer tangent also softened the Hafenamt lettering and narrow helmet details.

## Watch out
Compare identical source frames at low and high resolutions. Replaying a match at a different time can move individual raindrops. Include a fine wire against snow, a point light, and a red-green edge of equal brightness.

In the code: ui/js/desktop/apps/voxel-territory/smoothing.js
