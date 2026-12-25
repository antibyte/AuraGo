---
title: Give large WasBas projects more compile time and test showcase games in a tiny world
author: Andreas
date: 2026-12-25
branch: feature/wasbas-eisenflut
id: l-1609939b
scope: repo
status: active
src: agent
touches:
  - internal/wasbas/compiler/compiler.go
  - internal/wasbas/examples/eisenflut/main.bas
  - ui/js/wasbas/runtime/gfx3d-render.js
  - internal/wasbas/examples/eisenflut/arms.bas
---

## Decided
- A large WasBas project gets a longer compile budget instead of a smaller program. The showcase game is about 420 KB of BASIC, and on a fully loaded PC one compile took longer than 15 seconds. Running optimizer passes on several cores helped only a little there, so the budget grows with the source size.
- Gallery games run in a tiny deterministic world during tests, because the interpreter allows 120 million steps. Textures, land and spawns each need their own small test size.
- Shader programs must outlive the last material that uses them by one frame. A game that rebuilds its meshes every frame otherwise recompiles the same shader again and again.

## Tried and ruled out
- Raising the budget only to 15 seconds for this size: the gallery test still hit the limit on a busy machine.
- Shrinking only the effect textures of the test world: the overview map and the land grid cost far more.

## Watch out
- The special weapon that is charged by kills must not count its own kills. Otherwise one shot recharges the next one at once and empties the sky.
- A demo log golden is written before the second compile, so a failed update run can still leave fresh goldens behind. Run the test again without updating.

In the code: `internal/wasbas/compiler/compiler.go` (`deadlineFor`), `internal/wasbas/examples/eisenflut/main.bas` (`tiny`, F9 held in frame 0), `ui/js/wasbas/runtime/gfx3d-render.js` (`retire`), `internal/wasbas/examples/eisenflut/arms.bas` (nova).
