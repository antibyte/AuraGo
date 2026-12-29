---
title: Round decorative pixel sizes when WasBas demo logs compare trigonometry across runtimes
author: Andreas
date: 2026-12-29
branch: main
id: l-40e5f0f7
scope: repo
status: active
src: agent
touches:
  - documentation/wasbas-manual/en/43-physics.md
  - documentation/wasbas-manual/en/ref/a.md
  - documentation/wasbas-manual/en/ref/c.md
  - documentation/wasbas-manual/en/ref/e.md
  - documentation/wasbas-manual/en/ref/s.md
  - documentation/wasbas.md
  - internal/server/AGENTS.md
  - internal/server/wasbas_app_browser_test.go
  - internal/wasbas/AGENTS.md
  - internal/wasbas/builtins/builtins.go
---

## Decided
Round decorative radii to pixels when their trig results reach an exact WasBas demo command comparison. Leave motion and collision coordinates at full precision.

## Tried and ruled out
A visually correct frame and a green Go gallery run still failed across all three WebAssembly profiles. Go and V8 evaluated the same cosine a last bit apart. Replacing the Go golden alone would reproduce the mismatch.

## Watch out
Inspect the first mismatching command before changing the fixture. The command log compares raw arguments even when the renderer paints identical pixels.

In the code: internal/wasbas/examples/moonhop/art.bas, Meadow, 5 + 3 * Cos(54). Check with npm run test:wasbas after updating the gallery.
