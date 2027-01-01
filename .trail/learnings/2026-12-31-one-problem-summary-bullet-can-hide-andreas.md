---
title: One problem-summary bullet can hide a finished tool result
author: Andreas
date: 2026-12-31
branch: main
id: l-c51cebd2
scope: repo
status: active
src: agent
touches:
  - internal/agent/agent_loop_announcements.go
  - internal/agent/agent_loop_retry.go
  - internal/agent/agent_loop_completion_test.go
  - internal/agent/action_ledger.go
---

## Decided
A single problem-summary bullet can turn an otherwise complete short result into a plan. Isolate that variable by replaying the same tool output and bare completion signal with prose, labelled counts, bullets and numbered results. Assert the visible reply, the one public history row and exactly one tool call, with and without streaming.

## Tried and ruled out
Checking the handler alone missed this failure across unrelated integrations. The proposed answer was already available, so another tool invocation could repeat a completed operation. A global relaxation of the announcement detector would also accept unfinished plans.

## Watch out
In the code: internal/agent/agent_loop_announcements.go decides which visible result is eligible for a one-reply confirmation in internal/agent/agent_loop_retry.go. Keep the display text intact and test mixed lists, revised answers and intervening calls in internal/agent/agent_loop_completion_test.go. Count distinct audit action IDs within a turn when checking repeats.
