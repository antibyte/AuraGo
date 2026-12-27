---
title: Keep the Voxel Territory hit click clear of the MP 40 report
author: Andreas
date: 2026-12-27
branch: main
id: l-e17e8eb1
scope: repo
status: active
src: agent
touches:
  - documentation/voxel-territory.md
  - scripts/AGENTS.md
  - scripts/test-voxel-territory-feedback.mjs
  - scripts/test-voxel-territory-presentation.mjs
  - scripts/test-voxel-territory-rules.mjs
  - ui/css/desktop-app-voxel-territory.css
  - ui/desktop_voxel_territory_browser_test.go
  - ui/js/desktop/apps/voxel-territory/AGENTS.md
  - ui/js/desktop/apps/voxel-territory/audio.js
  - ui/js/desktop/apps/voxel-territory/game.js
---

## Decided
Check the dry hit cue against every local weapon at its in-game gain before changing volume. The 1.14 kHz body click kept a separate transient even against the MP 40. Keep the shot itself unchanged.

## Tried and ruled out
A 1.03 kHz click was clear with the Thompson but almost buried under the MP 40. At 1.14 kHz the weakest separation across the five reports went from about 0 to 6 dB in the measured band. Louder master gain would change the entire battlefield.

## Watch out
This is a masking check, not an overall loudness target. Repeat it if the gun samples or cue scheduling change.

In the code: ui/js/desktop/apps/voxel-territory/audio.js and audio-takes.js. Compare the maximum spectral peaks of the cue at feedback gain and each soft-clipped shot in the same 140 Hz band centred on the click. Use a 42 ms Hann window starting 32 ms after firing.
