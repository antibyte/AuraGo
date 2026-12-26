---
title: "The memory store is switched on in place, and long-lived services ask for the current guardian"
author: Andreas
date: 2026-12-26
branch: claude/epic-maxwell-854499
cost: { minutes: 1, tokens: 8049 }
id: l-dcc60ffa
scope: repo
status: active
src: agent
touches:
  - internal/memory/embedding_recovery.go
  - internal/memory/long_term.go
  - internal/server/setup_handlers.go
  - internal/server/runtime_refs.go
  - internal/security/llm_guardian.go
  - internal/tools/email_watcher.go
  - internal/agent/maintenance_controller.go
---

## Decided
The first setup no longer replaces the memory store. It switches the store from startup on in place, because about ten holders keep that object: heartbeat, maintenance, file indexer, chat bots, A2A and the knowledge graph. After the setup all of them worked with a closed store until the next restart. This takes over from the older learning "Fields of Server that change at run time get an accessor" where that one says to publish a new store before closing the old one, and that long-lived holders keep old values.

The guardian is still replaced, because a run that already holds the old one may finish with it. Services that outlive a config save hold a function that returns the current guardian. The heartbeat builds its whole run configuration at every wake-up.

## Tried and ruled out
A function that returns the current store, as for the guardian: every holder and the knowledge graph would need it, and the work that main registers for a late switch-on would still sit on the first store and never run. Restarting the services after the setup: more moving parts for the same result.

## Watch out
The embedding function that collections and the knowledge graph receive must stay the same function; it looks up the current provider at each call. A run of the embedding check that was cancelled must not mark the store ready or switch it on, otherwise the old provider's check can win over the new one.

The email watcher also took the scan switch from its startup configuration, so mail passed unscanned after scanning was switched on in the settings. When a poller gets a live guardian, check that the switch that turns the guardian on is live too.

In the code: `EnableEmbeddings`, `startValidation` and `embedWithCurrentProvider` in `internal/memory`, `LLMGuardianSource` in `internal/security`, `buildHeartbeatRunConfig` in `internal/server`.
