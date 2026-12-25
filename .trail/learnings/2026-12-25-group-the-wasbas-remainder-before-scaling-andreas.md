---
title: Group the WasBas remainder before scaling a lane offset
author: Andreas
date: 2026-12-25
branch: main
id: l-1906707f
scope: repo
status: active
src: agent
touches:
  - documentation/desktop-icon-themes.md
  - documentation/findit.md
  - documentation/manuals/de/31-pixel.md
  - documentation/manuals/en/31-pixel.md
  - documentation/wasbas.md
  - internal/server/pixel_handlers.go
  - internal/server/pixel_handlers_test.go
  - internal/server/wasbas_app_browser_test.go
  - internal/wasbas/AGENTS.md
  - internal/wasbas/examples/examples_test.go
---

## Decided
Parenthesize the remainder before scaling an alternating side or lane. Check a moving scene from the player camera after the first few frames.

## Tried and ruled out
The original track compiled, produced a deterministic frame trace and responded to input, yet buildings sometimes obscured the entire ship. Moving the camera would hide the symptom. In WasBas multiplication binds more tightly than Mod, so an ungrouped parity expression also produced zero and placed buildings in the middle lane.

## Watch out
A successful build and a frame count cannot establish clearance along the route. Sample both sides as scenery wraps.

In the code: internal/wasbas/examples/riftrush/main.bas uses (j Mod 2) * 2 - 1 in Expressway. See internal/wasbas/parser/expr.go for the precedence table.
