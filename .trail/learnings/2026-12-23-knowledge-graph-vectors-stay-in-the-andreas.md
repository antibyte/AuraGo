---
title: "Knowledge graph vectors stay in the graph database across restarts, but not in backups"
author: Andreas
date: 2026-12-23
branch: main
cost: { minutes: 30, tokens: 981004 }
id: l-92efbd78
scope: repo
status: active
src: agent
touches:
  - internal/memory/graph_semantic_vectors.go
  - internal/memory/graph_semantic_reindex.go
  - internal/memory/graph_schema.go
  - internal/memory/snapshot_coordinator.go
---

## Decided
The search vectors of the knowledge graph are kept in the graph database itself, in two extra tables next to the facts. Before, they lived only in memory, so every restart asked the embedding provider about the whole graph again (about 3,900 calls and 40 minutes on the test server). They are a cache: the facts decide, and losing the tables only costs one new calculation.

Vectors are left out of snapshots and backups on purpose. They would grow every daily copy by about 65 MB, and user backups have a fixed size limit of 1 GiB.

## Tried and ruled out
- A separate file for the vectors: a deleted fact and its vector could then no longer go in one transaction, so text the user erased could survive as a vector after a crash.
- A vector column on the fact tables: each access counter update would rewrite about 16 KB.
- A cache keyed only by the text hash: a delete trigger cannot find its row.
- Raising the database schema version or listing the new tables as required: older databases would be refused or get an extra backup, although the tables may be missing at any time.

## Watch out
- Replacing a stored vector only when hash or model differ leaves damaged vectors in place forever, because their hash and model match. A vector that comes fresh from the provider always overwrites.
- Do not end a pass when the provider counts as down. After a restart nearly every row already has its vector, so three texts that always fail would keep the rest of the graph out of the search.
- Read the model fingerprint after the first embedding call. A local backend settles on its model only then.
- Strict writes store no vector and cost one call at the next restart. That is accepted, it closes itself.

In the code: `internal/memory/graph_semantic_vectors.go`, `internal/memory/graph_semantic_reindex.go` (`tryEmbed`), triggers in `internal/memory/graph_schema.go`, `dropSnapshotVectorCache` in `internal/memory/snapshot_coordinator.go`. Commit c29cbeff8.
