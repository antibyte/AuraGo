---
title: WasBas can reject a successful model response before the compiler sees any source
author: Andreas
date: 2026-12-24
branch: main
id: l-11b86106
scope: repo
status: active
src: agent
touches:
  - internal/server/wasbas_generate.go
  - internal/server/wasbas_generate_browser_test.go
  - ui/js/desktop/apps/wasbas/wasbas-agent.js
---

## Decided
When a program generator reports a gateway failure, correlate the model response with the outer request. Classify the completion inside the server because a successful HTTP response may contain an incomplete program.

## Tried and ruled out
The original and a repeat each had a successful upstream response immediately before the IDE request failed. The connection message alone led to the wrong diagnosis. Response size suggested a cutoff but could not establish the finish reason. A length-limited fixture reproduced the same failure path, even with text that happened to compile.

## Watch out
Do not feed partial programs back into correction prompts. Share the correction budget with compiler repair so the number of billable attempts remains bounded. Prove real streaming by holding the provider finish marker until the browser has displayed source in the read-only editor. Keep the editable project out of this stream so a failed generation cannot replace it.

In the code: internal/server/wasbas_generate.go handles POST /api/wasbas/generate. TestWasBasGenerateOutputLimit and TestWasBasGenerateLimitBrowser exercise the cutoff, correction and next submission.
