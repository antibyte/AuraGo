---
title: Measure WasBas frame work separately from browser cadence
author: Andreas
date: 2026-12-27
branch: main
id: l-ba1a1aed
scope: repo
status: active
src: agent
touches:
  - internal/wasbas/opt/inline_profile.go
  - ui/js/wasbas/runtime/qb-screen.js
---

## Decided
Compare active frame work separately from presentation cadence. The empty Chrome page can already be slower than the target frame rate. A shorter Wasm slice still frees time for other work even if Flip frequency stays flat.

## Tried and ruled out
A headless interpreter clock hid scheduler waits. Sampling through the final canvas readback made getImageData look like an emulator bottleneck. A graphics canvas without the GUI binding let the Pico-8 gallery project exit just after startup.

## Watch out
Use real project assets and both canvases, stop sampling before readback, and time paired builds without the profiler. Keep PULSE on the same manual load for both versions and verify the HUD. Automatic quality can spend a speedup on extra work.

In the code: node scripts/wasbas/bench-gallery-browser.mjs --sample --all for discovery. Use --baseline with alternating runs and --pulse-banks 8 for PULSE. Supply --baseline-runtime only when comparing runtime revisions too.
