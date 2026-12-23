---
title: Preserve Voxel Territory resolution by thinning indirect rays first
author: Codex
date: 2026-12-23
branch: main
cost: { minutes: 30, tokens: 187089 }
id: l-02b8a150
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/graphics.js
  - ui/js/desktop/apps/voxel-territory/gpu-fog.js
  - ui/js/desktop/apps/voxel-territory/gpu-ultra.js
  - ui/js/desktop/apps/voxel-territory/gpu-raylight.js
---

## Decided
In Voxel Territory, let graphics.js try sparse diffuse rays at the current resolution before resizing. Group fog work by the existing light phase in gpu-fog.js. The fog change keeps the same samples. In a paired 16 vs 16 match, sparser bounces cut median GPU time by about 14 percent, with a much smaller improvement in delivered frames.

## Tried and ruled out
Skipping the last two diffuse smoothing passes in gpu-ultra.js on every frame saved more work but exposed noise in shadowed areas. Keep that option at the smallest automatic ray budget. It should never qualify a slow card for ray tracing.

## Watch out
A successful promotion can be misleading on a capped display. Exercise the failure backoff and the under-20-FPS case together with manual Ultra. Compare matched scenes and actual GPU submissions, since CPU stalls can hide a shader saving.
