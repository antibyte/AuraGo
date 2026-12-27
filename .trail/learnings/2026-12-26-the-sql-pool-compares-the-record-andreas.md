---
title: "The SQL pool compares the record again before it keeps a connection, and an upload is staged without the lock"
author: Andreas
date: 2026-12-26
branch: claude/dazzling-mcnulty-37a6a8
cost: { minutes: 3, tokens: 34874 }
id: l-51b9bcc6
scope: repo
status: active
src: agent
touches:
  - internal/sqlconnections/pool.go
  - internal/sqlconnections/sqlite_storage.go
  - internal/sqlconnections/service.go
---

## Decided
`GetConnection` opens without the pool mutex, so before it stores the connection it reads the record again under the mutex and compares it with the one it opened from. Any difference closes the new connection and returns an error. Changes write the metadata first and call `CloseConnection` afterwards (`Service.Delete` did it the other way round), so a change is either seen by the comparison or finds the stored entry. `ImportSQLite` stages and checks the upload without the mutex; `publishSQLiteImport` takes it, checks the closed flag again and reads the record again.

## Tried and ruled out
Opening again inside `GetConnection` after a change: `ExecuteQuery` checked the permissions against the old record, and a second attempt would run the statement on a target nobody checked. A counter per connection ID instead of the comparison: it is one more map to keep in step, and it misses changes that do not call `CloseConnection`.

## Watch out
modernc.org/sqlite returns the context error even when the statement was already committed. The metadata update of an import therefore runs without the request context; with it, the error path deleted the file the metadata already pointed to. A leaked pool entry shows on Windows as a test that cannot delete its temporary directory.
