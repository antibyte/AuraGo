---
title: Lookups before an answer run side by side and optional ones stop waiting after two seconds
author: Andreas
date: 2026-12-23
branch: claude/chat-prep-latency
id: l-d0e0bfe7
scope: repo
status: active
src: agent
touches:
  - internal/agent/turn_retrieval.go
  - internal/memory/query_embedding.go
  - internal/memory/query_vector_wait.go
---

## Decided
- Only the calls to the embedding provider are slow (0.84 s each, sometimes 10 s), the database work is not. So the vectors are requested early and together, and the searches keep their order, ranking and packing. That kept the prompt text identical.
- The wait limit is a value on the context, not a deadline. A dead context means the user cancelled the turn; a reached limit only means "answer with what is there" and must not cause a second search in the same turn.
- One limit per stage, not per lookup, so several stuck lookups cannot add up.
- A late vector is still cached. The request belongs to no caller and ends by its own limit or when the store closes.
- Measured with provider answers as slow as on the live server: 6.9 s to 4.4 s normally, 16.1 s to 5.6 s when one optional lookup hangs.
- In the code: `internal/agent/turn_retrieval.go`, `internal/memory/query_embedding.go`, `internal/memory/query_vector_wait.go`.

## Tried and ruled out
- Running the searches themselves in parallel: their de-duplication depends on the order, so the prompt would change from run to run.
- A context deadline of two seconds around the optional lookups: the graph search returns an error then, and the turn ends as if it had been cancelled.
- A limit for the guide search and the first memory search on the message: the answer needs them. They keep their own limits, so a provider that hangs right there still delays the answer.

## Watch out
- Test fixtures with word-hash vectors can give two texts exactly the same score. Their order is then random and a recorded prompt text fails in one of three runs. Check that no two scores tie.
