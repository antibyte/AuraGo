---
title: Check where a prone casualty reaches after the joints are constrained
author: Andreas
date: 2026-12-31
branch: main
cost: { minutes: 12, tokens: 42439 }
id: l-cdec69f0
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/recovery.js
  - scripts/test-voxel-territory-presentation.mjs
---

## Decided
Validate prone help signals by projecting the rendered glove past the head on the horizontal pelvis-to-head axis. A pose can lift the hand while still reaching toward the boots.

## Tried and ruled out
Moving the wrist target alone leaves the face-down pose unchanged because that path uses a constrained shoulder swing and elbow hinge.

## Watch out
Vary the gesture independently of the available hand. Sample both signs after limiting, including revival during a reach.

In the code: ui/js/desktop/apps/voxel-territory/recovery.js and scripts/test-voxel-territory-presentation.mjs.
