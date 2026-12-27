---
title: "Fields of Server that change at run time get an accessor, the SQL pool is changed in place"
author: Andreas
date: 2026-12-26
branch: claude/exciting-mendeleev-0a8cb3
cost: { minutes: 21, tokens: 60715 }
id: l-43414958
scope: repo
status: active
src: agent
touches:
  - internal/server/config_handlers_main.go
  - internal/server/setup_handlers.go
  - internal/sqlconnections/pool.go
  - internal/sqlconnections/sqlite_storage.go
---

## Decided
`Server.LLMGuardian` and `Server.LongTermMem` are swapped at run time, so they are read and written only through the accessors in `runtime_refs.go`, behind their own leaf mutex `runtimeRefsMu`. `Server.SQLConnectionPool` is not swapped any more: one pool lives for the whole run and `ConnectionPool.Configure` changes it in place, because running agents, flows and the heartbeat copy the pointer when they start and would otherwise keep a retired pool.

## Tried and ruled out
Reusing `CfgMu` for the readers: many of them already hold it, a second `RLock` deadlocks as soon as a writer waits, and the setup and the provider save hold the write lock during slow I/O. An accessor for the SQL pool alone: it fixes the pointer race, but `GetConnection` on a closed pool opened new connections that nobody closed.

## Watch out
`Configure` waits for the pool mutex and closes connections, so it runs after `CfgMu` is released. `Available` and the limits are atomics, because connections are opened and tested without that mutex. A closed `ChromemVectorDB` answers `ErrVectorDBClosed`, so publish the new store first and close the old one afterwards. Long-lived holders such as the heartbeat and the maintenance loop still keep the memory store and the guardian they got at the start.
