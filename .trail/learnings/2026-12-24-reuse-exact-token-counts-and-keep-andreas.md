---
title: Reuse exact token counts and keep speculative graph queries local
author: Andreas
date: 2026-12-24
branch: main
cost: { minutes: 30, tokens: 48061 }
id: l-0ee8727e
scope: repo
status: active
src: agent
touches:
  - internal/agent/agent_loop.go
  - internal/agent/helper_llm_manager.go
  - internal/agent/request_budget.go
  - internal/agent/schema_measurement.go
  - internal/agent/token_count_cache.go
  - internal/agent/turn_retrieval.go
  - internal/memory/query_embedding.go
  - internal/memory/session_token_counts.go
  - internal/prompts/builder_modules.go
  - internal/prompts/module_snapshot.go
---

## Decided
In `internal/agent/token_count_cache.go` keep exact base counts per conversation and keep schema sizes local to one selection. Clear the schema measurement before the final wire check. In `internal/memory/query_embedding.go` prepare only one likely reverse graph query through the managed local embedder while ranking runs.

## Tried and ruled out
Reading every root prompt file on a different worker lost to sequential reads on the Windows checkout. Reusing the already validated module list for a layout retry avoids that work while retaining content checks on new requests.

## Watch out
A compatible endpoint on localhost can forward requests. Do not send speculative memory text to it. Check the managed runtime and use the exact sanitized query including the trust tag. Never replace the final selected fact with the predicted candidate.
