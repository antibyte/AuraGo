---
title: Test Voxel Territory contact shuffles from the first audible take
author: Codex
date: 2026-12-25
branch: main
cost: { minutes: 29, tokens: 6691 }
id: l-265b0f61
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/action-audio.js
  - ui/js/desktop/apps/voxel-territory/audio-takes.js
  - scripts/test-voxel-territory-presentation.mjs
---

## Decided
In Voxel Territory, begin each five-take assertion on a fresh instance of actionAudio or before any audible event for that material. The stable selector is both the cooldown key and the independent shuffle state.

## Tried and ruled out
Checking an arbitrary rolling group of five is unreliable. One earlier audible test hit can split the group across a bag refill. Adjacent takes must still differ, but a nonadjacent repeat is valid across that boundary.

## Watch out
Exercise a remote shooter with a nearby impact and the reverse. The old water cue used the shooter, so two coincident positions could mask the regression. Keep private head passes separate from shared material contacts.
