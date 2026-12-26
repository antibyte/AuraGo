---
title: "Every EasyDrag start gets its own trigger data, and a race check must keep the order of the CI report"
author: Andreas
date: 2026-12-26
branch: claude/radar-test-race
cost: { minutes: 1, tokens: 2894 }
id: l-ad5a7620
scope: repo
status: active
src: agent
touches:
  - internal/flows/radar_test.go
  - "internal/flows/radar.go#StartRadar"
  - "internal/flows/service_runs.go#bridgeRecord"
---

## Decided
- A run keeps the trigger data it was started with and reads it once more in its finish hook, after its final status is stored. Whoever starts a run hands over a new map each time. The product already did; only the Radar test reused one map, so only the test changed.

## Tried and ruled out
- The old test alone in 10 fresh Linux processes: 0 races, although it had failed on the GitHub runner. A green run alone proves nothing here.
- A 200 ms delay in front of the read: also 0 of 10. It turns the order round: the read then comes after the test's write and its next start. Probably pooled JSON buffers then order the two for the race detector; not checked.

## Watch out
- Read the race report for its order before adding a delay. The side listed as "previous" has to stay first, and the other goroutine must do nothing in between: any lock, database or JSON call can hide the race. Here a finish hook delayed by 30 ms and a test that waits 100 ms right before its write made the old test fail 10 of 10 times and the new one pass 10 of 10.

In the code: `StartRadar`, `bridgeRecord`, `TestRadarTargetsPublishedEntryAndPreservesManualInput`, CI run 52010549759 (job "Go race tests (flows)").
