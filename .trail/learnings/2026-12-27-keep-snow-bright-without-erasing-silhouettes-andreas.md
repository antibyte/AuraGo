---
title: Keep snow bright without erasing silhouettes in comic mode
author: Andreas
date: 2026-12-27
branch: main
id: l-0ded1855
scope: repo
status: active
src: agent
touches:
  - documentation/voxel-territory.md
  - ui/js/desktop/apps/voxel-territory/AGENTS.md
  - ui/js/desktop/apps/voxel-territory/comic.js
  - ui/js/vendor/voxel-territory/game.esm.js
  - ui/js/vendor/voxel-territory/manifest.json
---

## Decided
Tune ink on the same captured scene before and after each change. Pair a small white flake over a midtone with a dark helmet against a snowfield. A directional sample past the bright side distinguishes them even though both have a strong local edge.

## Tried and ruled out
Suppressing ink for bright pixels or a smooth local gradient erased parts of the skyline and still drew dark rings on flakes. A wider symmetric filter cost more without resolving that ambiguity.

## Watch out
A night sky alone misses the large-flake case. Keep a wire and a warm window in the comparison to catch loss of fine linework and orange halos. Measure the comic pass separately from the whole frame.

In the code: ui/js/desktop/apps/voxel-territory/comic.js. Compare Frostpass and Hafenfeuer with AURAGO_VT_COMIC=1 on both renderers.
