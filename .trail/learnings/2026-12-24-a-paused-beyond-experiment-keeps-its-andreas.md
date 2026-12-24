---
title: A paused Beyond experiment keeps its answer and releases the model slot
author: Andreas
date: 2026-12-24
branch: main
id: l-5e2042a2
scope: repo
status: active
src: agent
touches:
  - documentation/beyond.md
  - documentation/desktop-icon-themes.md
  - documentation/findit.md
  - documentation/manuals/de/31-pixel.md
  - documentation/manuals/en/31-pixel.md
  - internal/beyond/AGENTS.md
  - internal/beyond/episodes.go
  - internal/beyond/runs.go
  - internal/server/AGENTS.md
  - internal/server/beyond_episode.go
---

## Decided
A pause can arrive between dispatching a paid request and publishing its result. Let the original worker finish the attempt and hold its answer after releasing shared model capacity. Keep its original authorization and gate publication too, because an Oracle day can finish with no further model request.

## Tried and ruled out
Suspending only polling leaves the model spending the daily allowance. Cancelling and repeating the turn risks paying twice and changing a decision. Waiting for resume inside the model slot could leave unrelated experiments unable to run.

## Watch out
Go runs deferred calls in reverse order. The wait for resume has to run after the slot, route and accounting defers. Stop and grant revocation must still wake the worker. A missing pause response needs a status read before inferring that the run is active.

In the code:
- internal/server/beyond_model.go, beyondCall
- internal/beyond/pause.go, Run.WaitReady and the publication check
- internal/server/beyond_pause_test.go, TestBeyondPauseAndResume
