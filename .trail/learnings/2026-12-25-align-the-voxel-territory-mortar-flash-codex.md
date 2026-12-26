---
title: Align the Voxel Territory mortar flash with the recorded ignition
author: Codex
date: 2026-12-25
branch: main
cost: { minutes: 30, tokens: 29128 }
id: l-6415128d
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/devices.js
  - ui/js/desktop/apps/voxel-territory/audio.js
  - scripts/test-voxel-territory-specialists.mjs
---

## Decided
Keep the approved mortar launch in one take. The shell's quick metallic slide leads into the heavier report after about 220 ms. Commit the round and play the audio at load, then start the projectile, kick and flash on the simulation clock at ignition.

## Tried and ruled out
A longer glide and softer ignition made the launch feel sluggish. Layering a latch or a slowed gunshot over the new recording doubles a sound that already has both cues.

## Watch out
Measure the first pressure transient again if the recording changes. A snapshot drains its events, so verify the load and ignition in successive snapshots. Each weapon's impact rotation is independent of the launch.
