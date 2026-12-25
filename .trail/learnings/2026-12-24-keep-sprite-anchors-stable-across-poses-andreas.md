---
title: Keep sprite anchors stable across poses and direction changes
author: Andreas
date: 2026-12-24
branch: main
id: l-d2d89aed
scope: repo
status: active
src: agent
---

## Decided
Keep one projection and one origin for the entire animation, across turns and across the pieces of an assembly. Fit all sampled poses together. A side-facing facade must show its front from either heading so a door socket stays on the same ground line.

## Tried and ruled out
Per-frame centering moved a top-down tank by 17 pixels as its silhouette changed. Adding half a turn to a tilted building exposed the back, shifting its entrance vertically even though every frame had the same dimensions. Counting distinct frame IDs also missed identical drawings.

## Watch out
Check the composed object, the socket in world space and decoded pixels. A stationary part can belong to a moving vehicle. Compare the last pose to the first, then verify the sequence in the exported game.

In the code:
- assets/game-maker-worlds/render-pixels.mjs fits the pose envelope and reverses the side view.
- scripts/pack_game_sprites.py checks visible movement across vehicle parts.
- TestWorldPackExportBrowser checks the entrance and head after scaling and facing changes.
