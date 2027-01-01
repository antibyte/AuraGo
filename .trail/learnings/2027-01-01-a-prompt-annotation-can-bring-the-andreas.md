---
title: A prompt annotation can bring the same error back from the archive
author: Andreas
date: 2027-01-01
branch: main
id: l-1ffedf6b
scope: repo
status: active
src: agent
touches:
  - ".github/workflows/security-gates.yml"
  - internal/agent/AGENTS.md
  - internal/agent/history_compression_coordinator.go
  - internal/agent/history_compression_coordinator_test.go
  - internal/audit/ui_browser_ci_test.go
  - internal/memory/AGENTS.md
  - internal/memory/conversation.go
  - internal/memory/history.go
  - internal/security/AGENTS.md
  - internal/security/egress_browser_test.go
---

## Decided
An explanation added only to a model's copy of a reply must be accounted for wherever the original reply is compared with that copy. Keep the archive verbatim. Compare assistant messages with the known notice removed only where the other representation lacks it.

## Tried and ruled out
Checking the prompt and the archive separately looked correct. Forced compaction still left the annotated error alongside its recap. After that was fixed, a search returned the same error again without the notice because the database text differed from the model's copy. Probe the handoff with the original session, an annotated request and an archive search.

## Watch out
Only match the corresponding assistant message. Preserve the current task, tool identifiers, pinned turns and evidence from other requests.

In the code: internal/agent/history_compression_coordinator.go, internal/memory/conversation.go and internal/memory/history.go. Verify TestPersistentCompressionUsesStableIDsAndReusesSummaryInRequest.
