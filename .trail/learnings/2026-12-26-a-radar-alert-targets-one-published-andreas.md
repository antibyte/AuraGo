---
title: A Radar alert targets one published entry and keeps its automatic origin
author: Andreas
date: 2026-12-26
branch: main
id: l-f33ff74c
scope: repo
status: active
src: agent
---

## Decided
An event configured in Radar belongs to one published EasyDrag entry point. The monitor owner chooses the exact node, including when several entries accept the same device. Keep the start automatic even when the owner selects a manual entry.

## Tried and ruled out
The generic app event broadcast can also start a second flow with an empty resource filter. Sending an empty string through the mission bridge normalizes it to an empty object, which takes precedence over the manual entry's published sample. In a multiple-entry run the engine also records skipped branches, so a two-step assertion obscures which input actually ran.

## Watch out
A restart can happen between accepting a run and persisting its outcome. An unknown receipt must stay unknown. Never infer that it is safe to start again from missing history.

In the code: internal/flows/radar.go, internal/flows/service_runs.go, internal/flows/radar_test.go and internal/radar/monitor_store.go.
