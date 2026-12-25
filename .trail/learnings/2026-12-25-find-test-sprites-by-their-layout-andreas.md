---
title: Find test sprites by their layout because artwork rebuilds move frames and atlas pages
author: Andreas
date: 2026-12-25
branch: claude/determined-diffie-6f7446
cost: { minutes: 54, tokens: 253383 }
id: l-c7f56f7a
scope: repo
status: active
src: agent
touches:
  - internal/server/wasbas_library_animation_test.go
  - internal/server/wasbas_library_browser_test.go
  - internal/server/wasbas_library_test.go
  - internal/server/wasbas_library.go
---

## Decided
Tests of the WasBas asset library look for a clip by the property they need, for example one that leaves its first atlas page and returns to its opening pose. When no bundled clip has the property, give a real pack a changed animation list in memory. That still reads real pixels, which an invented pack cannot do.

## Tried and ruled out
Pinning a named clip broke as soon as the artwork was redrawn: the boar hit moved onto a single page and the ranger idle lost its held pose. The library code was right both times. Switching to another named clip would only last until the next repack.

## Watch out
No bundled clip differs from its stored cells since that rebuild, so only the changed list covers the fresh path. The browser test had the same stale expectation and nobody noticed, because it is skipped without the browser opt-in. Fully opaque atlas pages decode to another colour type than the assembled strip. Compare colour values, or identical pixels count as different.

In the code:
- internal/server/wasbas_library_test.go: wasbasCheckStrip compares each pose with its source cell.
- internal/server/wasbas_library_animation_test.go replays ranger_idle as 0, 1, 2, 1.
- AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)TestWasBasLibrary' -count=1 -timeout 15m
