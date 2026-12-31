---
title: "Close a serial port that is still opening, because a cancelled open leaves it blocked until the page reloads"
author: Andreas
date: 2026-12-31
branch: cyd-audit-fixes
id: l-49aa399c
scope: repo
status: active
src: agent
touches:
  - deploy/docker/Dockerfile.cyd-builder
  - deploy/docker/cyd-builder/cyd-build
  - internal/agent/AGENTS.md
  - internal/agent/agent_dispatch_cyd_creator.go
  - internal/agent/agent_dispatch_cyd_creator_test.go
  - internal/cydcreator/AGENTS.md
  - internal/cydcreator/builds.go
  - internal/cydcreator/diagnostics.go
  - internal/cydcreator/diagnostics_test.go
  - internal/cydcreator/jobs_run.go
---

## Decided
Closing a serial session waits for an open that is still running and then closes the port. Only one connect runs at a time, and a cancelled run may release its own lease but never touches the state of a newer one (a generation number decides).
Switching an app off or making the desktop read-only has to stop running agent jobs through the service itself: the agent works on a copy of the configuration taken when its phase began, so checks against that copy never see the change.

## Tried and ruled out
Disabling the Connect button alone: closing the window or starting a flash while the port opens leaks it in the same way.
Following the audit's click sequence: with 150 ms between two clicks nothing breaks. The fault needs the second click while the first open is pending.
Showing the policy as the reason for every failed job: it would hide a publication that somebody has to review.

## Watch out
Both clicks share one lease of the same owner, so an "already open" check on the lease does not help.
Wait for the browser's own open promise, not for the wrapped one, or closing and opening wait for each other.

In the code: ui/js/desktop/apps/cyd-creator-serial.js (makeLease), cyd-creator-monitor.js (runConnect), internal/cydcreator/policy.go, classifyJobError in jobs_run.go. Tests: scripts/test-cyd-creator-flash.mjs, scripts/test-cyd-creator-shell.mjs, policy_test.go.
