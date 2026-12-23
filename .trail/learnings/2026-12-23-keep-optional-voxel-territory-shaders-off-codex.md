---
title: Keep optional Voxel Territory shaders off the default startup path
author: Codex
date: 2026-12-23
branch: main
id: l-3de1c9fa
scope: repo
status: active
replaces: l-68363e08
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/webgpu.js
  - ui/js/desktop/apps/voxel-territory/graphics.js
  - ui/js/desktop/apps/voxel-territory/game.js
  - ui/desktop_voxel_territory_browser_test.go
---

## Decided
Start the classic renderer alongside profile loading. Only an explicit Ray tracing choice with comic style off waits for optional shader compilation before the first menu frame or on leaving settings. A new Automatic profile should reach the menu on the classic path. Allow a background request only when actual play has shown enough headroom.

## Tried and ruled out
Waiting for every ray pipeline fixed a late lighting change but delayed startup for people who never use them. Starting compilation eagerly and skipping the await would still spend those resources. The menu must distinguish a selectable preset from a compiled one.

## Watch out
A successful settings switch alone misses eager work. Check real shader requests before trying the preset and with that choice saved. The tested classic start created five WebGPU modules, versus 33 for the full path. The stable assertion is that the optional surface module is absent on a classic startup. Keep the same request if a player opts in during a background compile. A completed request must not overrule the current choice.

In the code:
ui/js/desktop/apps/voxel-territory/webgpu.js
ui/js/desktop/apps/voxel-territory/game.js
ui/js/desktop/apps/voxel-territory/graphics.js
ui/desktop_voxel_territory_browser_test.go
