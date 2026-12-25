---
title: Anchor CYD icon motion to the stationary part of the drawing
author: Andreas
date: 2026-12-24
branch: main
cost: { minutes: 29, tokens: 228517 }
id: l-39798026
scope: repo
status: active
src: agent
touches:
  - scripts/cyd_icon_motion.py
  - internal/cydcreator/icon_alignment.go
  - ui/js/desktop/apps/cyd-creator-icons.js
---

## Decided
Register old CYD six-frame icon sequences against the stationary part of frame zero because this reduced mean horizontal travel of the 64 px coffee machine from 4.1 to 0.5 px across the eight styles and tones. Apply the same source-pixel offset during firmware generation and browser rendering to preserve existing project images, asset IDs and deduplication. Use a single fixed coordinate system for new motion layers.

## Tried and ruled out
A common bounding box and scale still let artwork jump when its margins vary from cell to cell. Centering the entire silhouette follows a waving arm, raindrops or passing blades. Matching the housing, cloud or mast keeps these details free to move.

## Watch out
A rotating sixfold snowflake can match the wrong spoke. Its alpha centroid gives a more stable axis. Check wraparound and round at source resolution before fitting a larger widget. Measure motion after correction, including masks at 24 px.

In the code: scripts/cyd_icon_motion.py, internal/cydcreator/icon_alignment.go, ui/js/desktop/apps/cyd-creator-icons.js
