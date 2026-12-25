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
  - internal/wasbas/sema/decls.go
  - internal/wasbas/lower/module_data_test.go
---

## Decided
- A large WasBas project gets a longer compile budget instead of a smaller program. The showcase game is about 420 KB of BASIC, and on a fully loaded PC one compile took longer than 15 seconds. Running optimizer passes on several cores helped only a little there, so the budget grows with the source size.
- Gallery games run in a tiny deterministic world during tests, because the interpreter allows 120 million steps. Textures, land and spawns each need their own small test size.
- Shader programs must outlive the last material that uses them by one frame. A game that rebuilds its meshes every frame otherwise recompiles the same shader again and again.
- When WasBas tests fail only with a compile time limit or a busy compiler, repeat the failed cases with two parallel compiles before looking for a bug. Every program has a real-time limit of 5 seconds or more, so a fully loaded PC produces failures that have nothing to do with the code.
- The items of the main file stay first in the shared data list, and those of imported modules follow. Putting modules first would have changed what existing programs read after a plain Restore.

## Tried and ruled out
- Raising the budget only to 15 seconds for this size: the gallery test still hit the limit on a busy machine.
- Shrinking only the effect textures of the test world: the overview map and the land grid cost far more.
- Running the gallery, conformance and the other WasBas packages at the same time while other sessions used the PC: 90 cases failed, 14 of them demos. All of them passed in the repeat with few parallel compiles, and the compiler was the same.
- Trusting the check command alone: a program whose module jumps to its own data passed the check and only failed in the build.

## Watch out
- The special weapon that is charged by kills must not count its own kills. Otherwise one shot recharges the next one at once and empties the sky.
- A demo log golden is written before the second compile, so a failed update run can still leave fresh goldens behind. Run the test again without updating.

In the code: `internal/wasbas/compiler/compiler.go` (`deadlineFor`), `internal/wasbas/examples/eisenflut/main.bas` (`tiny`, F9 held in frame 0), `ui/js/wasbas/runtime/gfx3d-render.js` (`retire`), `internal/wasbas/examples/eisenflut/arms.bas` (nova).
- One case that hits the limit also fails the whole Node run, although every other comparison in it passed. Start that run when nothing else of yours is compiling.
- A project with several files needs its own test. The single-file conformance cases could not show that data in imported modules was never collected.

In the code: `WB5006` and `WB5008` in the test output, `go test -c` and then `-test.run '^TestDemos/all/(a|b)$' -test.parallel 2`, `npm run test:wasbas`, `internal/wasbas/sema/decls.go` (`collectData`), `internal/wasbas/lower/module_data_test.go`.
