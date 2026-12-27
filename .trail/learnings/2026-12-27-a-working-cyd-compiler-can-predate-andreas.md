---
title: A working CYD compiler can predate the simulator
author: Andreas
date: 2026-12-27
branch: main
id: l-8a134ec9
scope: repo
status: active
src: agent
touches:
  - documentation/cyd-creator.md
  - documentation/manuals/de/25-cyd-creator.md
  - documentation/manuals/en/25-cyd-creator.md
  - internal/config/config.go
  - internal/cydcreator/AGENTS.md
  - internal/cydcreator/builder.go
  - internal/server/AGENTS.md
  - internal/server/cyd_creator_builder.go
  - internal/server/cyd_creator_builder_test.go
  - scripts/test-cyd-creator-shell.mjs
---

## Decided
Check the installed builder's OCI version when a CYD build succeeds but the simulator is unavailable. The same rolling registry tag can still point at an older local compiler. Offer an explicit in-app update and keep existing builds usable.

## Tried and ruled out
Checking the tag or treating a trusted image as proof of simulator support misses a working 1.0.x installation. A Docker pull alone changes the local ID without refreshing AuraGo's in-memory pull record. Rebuilding the firmware does not add the missing emulator.

## Watch out
Only a pull through CYD Creator records the replacement image for a rolling tag. The saved startup verdict is separate from the interactive session.

In the code: internal/server/cyd_creator_builder.go checks the inspected version after image trust. TestCYDBuilderSimulatorUpdate and TestDesktopCYDCreatorShellBrowser cover the upgrade from 1.0.4 to a simulator-capable builder.
