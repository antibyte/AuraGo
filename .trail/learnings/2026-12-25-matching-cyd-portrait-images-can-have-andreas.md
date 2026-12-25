---
title: Matching CYD portrait images can have opposite touch axes
author: Andreas
date: 2026-12-25
branch: main
cost: { minutes: 29, tokens: 308347 }
id: l-0a8d1d20
scope: repo
status: active
src: agent
touches:
  - internal/server/cyd_creator_simulation.go
---

## Decided
Confirm the display and the touch transform separately with the running firmware because the same portrait picture can require different touch coordinates on two boards. Use the firmware's startup message to select a mapping even when opening a build from before a project rotation.

## Tried and ruled out
A raw portrait tap on the same red/green/blue/yellow test pattern returned opposite mirrored axes on the original CYD and the capacitive panel. Deriving input from the displayed corner order alone hit the opposite corner. Sampling the first frame after boot also mixed the splash screen with the new application's bottom row.

## Watch out
Wait for all five target colours in the same frame and advance on the application's press and release events. A static SPI screen may produce no further frames after a press.

In the code:
- `internal/server/cyd_creator_simulation.go` uses `cydPanelFromBoot` in `internal/server/cyd_creator_simulation_display.go` to handle esp32sim's SPI axis swap and RGB native scanout. With rotation 1, raw (23,17) reached (217,16) on esp32-2432s028r and (23,302) on esp32-2432s024c. Recheck `TestCYDSimulationDisplayLive` on emulator or controller changes.
