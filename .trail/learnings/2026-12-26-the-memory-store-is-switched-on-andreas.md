---
title: "The memory store is switched on in place, and long-lived services ask for the current guardian"
author: Andreas
date: 2026-12-26
branch: claude/epic-maxwell-854499
cost: { minutes: 2, tokens: 9793 }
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
  - internal/server/config_restart_reasons.go
  - internal/a2a/executor.go
---

## Decided
The first setup no longer replaces the memory store. It switches the store from startup on in place, because about ten holders keep that object: heartbeat, maintenance, file indexer, chat bots, A2A and the knowledge graph. After the setup all of them worked with a closed store until the next restart. This takes over from the older learning "Fields of Server that change at run time get an accessor" where that one says to publish a new store before closing the old one, and that long-lived holders keep old values.

The guardian is still replaced, because a run that already holds the old one may finish with it. Services that outlive a config save hold a function that returns the current guardian. The heartbeat builds its whole run configuration at every wake-up.

A setting that a running service reads must either be read live or reported as needing a restart; it must never be saved silently. Values that decide what someone may do (A2A keys and tokens, tool permissions, a mail account's agent access) are read live, because a revoked right has to end without a restart. Values that are bound to an open port, a registered route or a published agent card keep their startup state and report the restart.

The email watcher now always runs, with or without accounts. Before, it was not created when no account was watched at startup, so an account saved later was never watched.

The LLM Guardian is rebuilt when anything in its section differs. A list of compared fields goes stale: it had missed the rate limit, the tool levels and the model it inherits from the main LLM.

## Tried and ruled out
A function that returns the current store, as for the guardian: every holder and the knowledge graph would need it, and the work that main registers for a late switch-on would still sit on the first store and never run. Restarting the services after the setup: more moving parts for the same result.

Reporting a restart when mail accounts change: accounts are saved in three different places (Config, Mailer app, OAuth), each would need its own notice, and the live read was smaller.

Taking the old configuration right before the setup publishes the new one: saving the first admin password already publishes the patched configuration, so old and new were equal and the notice never came.

Reading the A2A routes and the agent card live: the routes are registered once in the mux, so half of the settings would still need the restart.

## Watch out
The embedding function that collections and the knowledge graph receive must stay the same function; it looks up the current provider at each call. A run of the embedding check that was cancelled must not mark the store ready or switch it on, otherwise the old provider's check can win over the new one.

The email watcher also took the scan switch from its startup configuration, so mail passed unscanned after scanning was switched on in the settings. When a poller gets a live guardian, check that the switch that turns the guardian on is live too.

In the code: `EnableEmbeddings`, `startValidation` and `embedWithCurrentProvider` in `internal/memory`, `LLMGuardianSource` in `internal/security`, `buildHeartbeatRunConfig` in `internal/server`.

A watcher that reads accounts live must forget the known mail numbers when an account's mailbox changes or its watching is switched off. They belong to the old mailbox; kept, they would make every old unread mail of the new one look like new mail.

Still silent: saving a provider that the embeddings use changes nothing in the running memory store and reports no restart.

In the code: `a2aStartupConfigChanged` in `internal/server/config_restart_reasons.go`, `watchedAccounts` in `internal/tools/email_watcher.go`, `buildRun` in `internal/a2a/executor.go`, `oldCfg` in `internal/server/setup_handlers.go`.
