---
title: Healthy dependent searches need separate waits
author: Andreas
date: 2026-12-24
branch: main
id: l-7a8f3cd4
scope: repo
status: active
src: agent
touches:
  - internal/agent/agent_loop.go
  - internal/agent/turn_retrieval_test.go
  - internal/agent/stream_text.go
  - internal/agent/token_count_cache.go
---

## Decided
- Give each healthy dependent stage its own vector wait. Once a lookup times out, reuse the expired wait so a stalled provider cannot multiply delays.
- Check every split against the visible deltas and the complete raw response. Share only exact token counts across models.

## Tried and ruled out
- One deadline cut the second lookup short even when both vectors took less than their individual limit. A small corpus skipped the earlier search and concealed the regression.
- Releasing JSON after an unrelated first key exposed wrappers starting with an ID. Matching keywords across a fixed window combined separate examples.

## Watch out
- Test a larger corpus with a graph fact reachable only from the selected memory. Verify the actual model input even when the primary result and first response text look correct.
