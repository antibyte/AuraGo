---
title: Cancel pending AuraSaga input before a quick resume can release it
author: Codex
date: 2026-12-29
branch: main
id: l-8fd5442d
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/aura-saga/ui-input.js
  - ui/js/desktop/apps/aura-saga/flow-play.js
  - scripts/test-aura-saga-flow.mjs
---

## Decided
Cancel an animated click and any buffered Enter when pausing AuraSaga. Preserve the player's draft so resuming the game cannot silently submit it or make the player type it again.

## Tried and ruled out
Pausing only the story queue let a click move the player while the menu was open. A manual save then recorded the destination. A guard that checks only whether the game is paused at dispatch time misses a quick resume before the fade unlocks the input.

## Watch out
In the code: ui/js/desktop/apps/aura-saga/ui-input.js owns a 160 ms click animation and a 600 ms Enter buffer independent of flow-queue.js. Keep both long pauses and quick resumes in node scripts/test-aura-saga-flow.mjs.
