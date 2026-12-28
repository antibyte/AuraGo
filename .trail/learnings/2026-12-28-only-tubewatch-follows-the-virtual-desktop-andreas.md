---
title: Only TubeWatch follows the Virtual Desktop switch at runtime
author: Andreas
date: 2026-12-28
branch: main
id: l-e9463a16
scope: repo
status: active
src: agent
touches:
  - documentation/audits/2026-12-28-tubewatch-audit.md
  - documentation/manuals/de/45-tubewatch.md
  - documentation/manuals/en/45-tubewatch.md
  - documentation/tubewatch.md
  - documentation/tubewatch/plans/2026-11-29-contract.md
  - internal/agent/tubewatch_tool.go
  - internal/server/AGENTS.md
  - internal/server/server.go
  - internal/server/tubewatch_etag_test.go
  - internal/server/tubewatch_handlers.go
---

## Decided
- TubeWatch starts and stops with `virtual_desktop.enabled` while the server runs: `syncTubeWatch` in `replaceConfigSnapshot` starts the service when the desktop was switched on, and `closeTubeWatch` withdraws the agent tool, clears the field and closes the store when it was switched off.
- Newspaper and Detective keep the startup-only pattern. The audit finding was about TubeWatch alone; changing the shared init pattern for the other two Desktop services would widen the blast radius without a finding.
- The runtime start needs `s.integrationCtx`; without it the start is skipped, so a config publication before the server lifetime exists cannot start a service.

## Tried and ruled out
- Rewriting the house pattern (`initX` only in the start path) for all three Desktop services: out of scope, and no finding existed for the other two.

## Watch out
- Callers of `replaceConfigSnapshot` hold `CfgMu`, so the start/stop work (store open, migration backup, `Close()` waiting for poller and worker) must stay short; a long migration blocks config readers.

In the code: internal/server/tubewatch_service.go (syncTubeWatch, initTubeWatch, closeTubeWatch, tubeWatchService), internal/server/server.go (replaceConfigSnapshot, tubeWatchMu)
