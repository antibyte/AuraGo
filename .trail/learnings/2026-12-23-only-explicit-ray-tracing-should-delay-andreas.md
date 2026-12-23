---
title: Only explicit ray tracing should delay the first Voxel Territory menu
author: Andreas
date: 2026-12-23
branch: main
id: l-68363e08
scope: repo
status: active
src: agent
touches:
  - documentation/desktop-icon-themes.md
  - documentation/findit.md
  - documentation/fritz-deluxe.md
  - documentation/manuals/de/31-pixel.md
  - documentation/manuals/en/31-pixel.md
  - documentation/voxel-territory.md
  - internal/server/AGENTS.md
  - internal/server/desktop_fritz_deluxe_test.go
  - internal/server/desktop_fritz_deluxe_tv.go
  - internal/server/pixel_handlers.go
---

## Decided
Only the explicit Ray tracing preset with comic style off should pay the optional compiler cost before the first menu frame. A new Automatic profile should reach the menu on the classic path. Allow a background request only when actual play has shown enough headroom.

## Tried and ruled out
Waiting for every ray pipeline fixed a late lighting change but delayed startup for people who never use them. Starting compilation eagerly and skipping the await would still spend those resources. The menu must distinguish a selectable preset from a compiled one.

## Watch out
A successful settings switch alone misses eager work. Count shader creation on the first device before trying the fixed preset and again with that choice saved. Keep the same request if a player opts in during a background compile. A completed request must not overrule the current choice.

In the code:
ui/js/desktop/apps/voxel-territory/webgpu.js
ui/js/desktop/apps/voxel-territory/game.js
ui/js/desktop/apps/voxel-territory/graphics.js
ui/desktop_voxel_territory_browser_test.go
