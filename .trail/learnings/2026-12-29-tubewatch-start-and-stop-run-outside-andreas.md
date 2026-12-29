---
title: TubeWatch start and stop run outside the config lock
author: Andreas
date: 2026-12-29
branch: main
id: l-c1abf068
scope: repo
status: active
replaces: l-e9463a16
src: agent
touches:
  - documentation/audits/2026-12-28-tubewatch-audit.md
  - documentation/manuals/de/45-tubewatch.md
  - documentation/manuals/en/45-tubewatch.md
  - documentation/tubewatch.md
  - internal/agent/tubewatch_tool.go
  - internal/agent/tubewatch_tool_fix_test.go
  - internal/agent/tubewatch_tool_test.go
  - internal/server/AGENTS.md
  - internal/server/newspaper_delivery.go
  - internal/server/server.go
---

## Decided
- TubeWatch start and stop never run under `CfgMu`. `syncTubeWatch` records only the requested state (`tubeWatchLife.want`, `gen++`) and hands the work to `go applyTubeWatchState()`, which reads the newest request again under `tubeWatchLife.apply`; the newest request wins and a burst of config publications ends in the state the last one asked for.
- The server lifetime comes from `startTubeWatch(ctx)` (`tubeWatchLife.ctx`), not from `s.integrationCtx` on the goroutine path: the server sets `integrationCtx` while it comes up, so a config publication in that window could otherwise start a second service.
- `closeTubeWatch` ends the lifecycle (`closed`), so no later config publication starts the service again, and it waits for a start or stop that is still running.

## Tried and ruled out
- Keeping the start/stop work short under `CfgMu` (the earlier rule): a delivery in flight holds `Service.Close()` through `wg.Wait()` for the Telegram client's 90 seconds or the SMTP two-minute deadline, and every config reader (auth, configuration, UI) waits with it.

## Watch out
- The lifecycle has two locks: `mu` guards `want`, `gen`, `applied`, `closed` and `ctx`, `apply` serialises the work. Read the request under `mu`, do the work under `apply`, never the other way round.
- A test must wait for `applied == gen` (helper `tubeWatchSettled`), not for the service pointer: the pointer changes before the request is answered.

In the code: internal/server/tubewatch_service.go (tubeWatchLifecycle, startTubeWatch, syncTubeWatch, applyTubeWatchState, closeTubeWatchLocked), internal/server/server.go (startTubeWatch call, tubeWatchLife field), internal/server/tubewatch_service_test.go (tubeWatchSettled, TestTubeWatchNewestRequestWinsWithoutBlockingTheCaller)
