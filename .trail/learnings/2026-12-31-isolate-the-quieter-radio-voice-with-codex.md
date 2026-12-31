---
title: Isolate the quieter radio voice with matched browser renders
author: Codex
date: 2026-12-31
branch: main
cost: { minutes: 30, tokens: 62729 }
id: l-f59e1e6a
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/receiver.js
  - scripts/test-voxel-territory-presentation.mjs
---

## Decided
For a radio overlap, render two passes in Chrome OfflineAudioContext before the master compressor. Subtract the foreground-only pass from the full mix sample by sample. Compare the difference to the earlier call played solo. This isolates a lost word or a missing gain recovery even when the new voice sounds fine.

In the code: drive receiver in ui/js/desktop/apps/voxel-territory/receiver.js with the shipped radio and foley clips. Use OfflineAudioContext.suspend(0.64) at 48 kHz, wait for the pause, issue the priority call and resume. The English tin and German walzer asides outlast medic-2 and medic-4 respectively. Check the middle of the overlap and again 340 ms after the shorter carrier ends.

## Tried and ruled out
Whole-mix levels cannot show whether the earlier speaker was cut off. The scheduler mock checks the gain commands but cannot measure what a browser renders. Use tolerance for the carrier end since the two duration sums can differ by a fraction of a sample.

## Watch out
In the foreground-only pass, substitute silent buffers of the same length for the first voice, both switches and its noise. Skipping that call advances the static loop to a different offset and makes the subtraction inaccurate.
