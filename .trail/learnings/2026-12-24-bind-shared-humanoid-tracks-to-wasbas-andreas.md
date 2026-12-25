---
title: Bind shared humanoid tracks to WasBas meshes by bone name
author: Andreas
date: 2026-12-24
branch: main
cost: { minutes: 24, tokens: 72783 }
id: l-d7826fbe
scope: repo
status: active
src: agent
touches:
  - internal/server/wasbas_library.go
  - internal/server/wasbas_library_files.go
  - ui/js/wasbas/runtime/gfx3d-scene.js
  - scripts/wasbas/test-g3d-unit.mjs
---

## Decided
Select Game Maker model animations by name in WasBas. For a character with a separate library, copy only the animation sample data into the imported GLB, and look up each target node by bone name in the destination rig. Keep the original file order for numeric playback.

## Tried and ruled out
Using the manifest position as an animation index would select the wrong action on fifteen marine models. Copying an entire library GLB would also bring along a demonstration mesh and rig from another character. The marine library uses different node indices from the models.

## Watch out
A successful load says nothing about which bone moves. Check every remapped target and the motion of two copies. A normal Three.js clone retains shared skeleton references, which would let the original move its twin.

In the code: internal/server/wasbas_library_glb.go, TestWasBasLibraryAnimations and TestWasBasLibraryBrowser. Run node scripts/wasbas/test-g3d-unit.mjs for independent skins and one-shot poses.
