---
title: A short list of memory hits does not prove a second search is redundant
author: Andreas
date: 2026-12-24
branch: main
id: l-305cf19c
scope: repo
status: active
src: agent
touches:
  - internal/agent/turn_retrieval.go
  - internal/agent/turn_retrieval_test.go
---

## Decided
- Keep the helper's scores. Skip the second vector lookup only when its merge cannot add a new document ID. A query returning fewer rows than requested may still miss the most useful document under a different wording.

## Tried and ruled out
- Using the number of hits as the size of the corpus. The similarity cutoff applies before the caller sees the results, and a file index may answer even when primary memory is exhausted.
- Using only the tiny complete corpus to exercise a slow helper lookup. That fixture now legitimately makes no such request, so it cannot detect repeated waits or lost primary results.

## Watch out
- Keep a complete corpus for the byte comparison and a larger one for latency and cancellation tests. A small corpus alone overstates the speedup on installations with file indexes.
- In the code: internal/memory/query_coverage.go and TestTurnRetrievalRequiresCompleteCoverage in internal/agent/turn_retrieval_test.go. The proof depends on the merge ignoring duplicate IDs. Reconsider it if an expanded hit can change an existing score.
