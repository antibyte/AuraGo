---
title: "EasyDrag server tests: prepare the started test server, never rewrite it"
author: Andreas
date: 2026-12-26
branch: claude/interesting-shaw-a98a5c
cost: { minutes: 1, tokens: 2972 }
id: l-98ed0b19
scope: repo
status: active
src: agent
---

## Decided

Three EasyDrag server tests raced under the race detector. The tests wrote `s.Cfg`, `s.Flows` or `s.PlannerDB` while the flow observer (`startFlowObservations`), the check after the start (`afterFlowsStart`) or a finishing run still read them. The product publishes whole config snapshots and sets `s.Flows` only before the start, so the tests were wrong there. They now set fields in the `prepare` hook of `c16StartedServer` and change settings with `c15PublishConfig`.

`s.DesktopHub` is different: `getDesktopService` replaces it at run time under `DesktopMu`, and five background senders read it without the lock. That was a bug of the product, so `currentDesktopHub` reads it under the lock.

## Tried and ruled out

`-count=20` is a weak check: the race detector reports the same race once per process, so a test that always races shows 1 failure in 20 runs. In fresh processes two of the tests failed 10 of 10 times. A `go test -overlay` copy with a 25 ms pause at the start of the background work and before its last broadcast made all three fail in the first run, and showed that no other `flows_*_test.go` test races.

## Watch out

`TestFlowStartFailureIsRecordedOncePerStreak` counts `flows_changed` events. With the hub set before the start it first has to take the event with reason `checked` out of the channel.
