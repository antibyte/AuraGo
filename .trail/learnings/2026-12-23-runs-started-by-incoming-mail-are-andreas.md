---
title: "Runs started by incoming mail are not conversations, and only edits by a person protect a memory from deletion"
author: Andreas
date: 2026-12-23
branch: main
cost: { minutes: 1, tokens: 0 }
id: l-d83fc0c4
scope: repo
status: active
src: agent
touches:
  - internal/agent/autonomous_context.go
  - internal/memory/memory_record_delete.go
  - internal/memory/embedding_recovery.go
  - internal/services/indexer.go
  - internal/security/spoken_credentials.go
---

## Decided
A run started by an incoming mail is not a conversation with the user. Its request and its answer are both stored as internal records, so nothing learns from them, and it no longer searches memory. Mail runs never appeared in the chat list, so nothing visible is lost.
A memory survives "delete chat with memories" only if a person edited it. Automatic archiving and compression do not count, and an unknown actor counts as a person, to stay on the safe side.
Nightly compression now runs without new facts, but graph pruning stays tied to new facts on purpose: it deletes by number of links and use only, and would remove correct entries on a quiet night.

In the code:
- `isAutonomousMessageSource` in `internal/agent/autonomous_context.go`
- `humanCurationEventSQL` and `deleteMemoryRecordsTx` in `internal/memory/memory_record_delete.go`
- `awaitEmbeddingRecovery` in `internal/memory/embedding_recovery.go`

## Tried and ruled out
- Treating a configured index path that is a file as "not a folder, skip it". A single file is a working configuration and the settings page allows adding one, so only a path that cannot be read counts as unavailable.
- Flagging any plain word after "password is". It caught ordinary sentences, so a plain word after "is" stays undetected. The credential check refuses a whole document, which makes a false hit expensive.

## Watch out
- An index folder that exists but is empty, such as a mount point without its drive, still loses its index.
- Work skipped because long-term memory was off at startup must be registered with `OnRecovered`, or it only happens after a restart.
- `TestLLMRouterIngressPrivacy` starts a child process with a 30 second limit. It fails on a busy machine and passes alone.
- To read the messages of a mail run in a test, use `GetSessionMessagesForBridge`; `GetSessionMessages` hides internal records.
