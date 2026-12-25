---
title: Judge the Voxel Territory MG 42 in bursts at both firing rates
author: Codex
date: 2026-12-24
branch: main
id: l-d19be404
scope: repo
status: active
src: agent
touches:
  - assets/voxel-territory/AGENTS.md
  - assets/voxel-territory/master.py
  - assets/voxel-territory/masters/foley/shot-mg42.wav
  - ui/3d/voxel-territory/foley/shot-mg42.ogg
---

## Decided
When adjusting `machine_gun` in `assets/voxel-territory/master.py`, judge the Voxel Territory MG 42 at both in-game firing rates. Keeping the initial crack and rolling off the sustained high band restored the weight of the shots in burst comparisons. Use the same offline master for the handheld and mounted guns.

## Tried and ruled out
The original mix sounded convincing on its own but its hiss built up between shots. Turning the whole gun down would also bury the useful low-mid report in combat.

## Watch out
Compare the decoded Vorbis at 116 ms spacing and at 12 shots per second. Inspect the tail as well as the first few milliseconds. Leave other firing sounds alone.
