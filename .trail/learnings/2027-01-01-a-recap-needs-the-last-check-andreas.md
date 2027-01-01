---
title: A recap needs the last check and the tool call that names its target
author: Andreas
date: 2027-01-01
branch: main
cost: { minutes: 21, tokens: 18516 }
id: l-844ef27b
scope: repo
status: active
src: agent
touches:
  - internal/agent/context_compression.go
  - internal/agent/agent_memory_helpers.go
---

## Decided

Keep both the failed attempt and the last check for each request and target. A native assistant message can have empty text and still be the only place that names a file. Carry the call ID on both sides. A successful call on another target cannot close the earlier error.

## Tried and ruled out

A clearer summary instruction alone cannot recover the end of a clipped message. In paired model runs, both recap paths initially kept the missing-file error and lost the successful reread. After retaining the end, a second fixture still lost both filenames only in the transient recap. The stored recap kept them because it already carried native metadata. A fresh request also picked up unrelated open notes through activity capture.

## Watch out

In the code: `buildCompressionTranscript` in `internal/agent/context_compression.go` and `buildTrimmedContextRecap` in `internal/agent/agent_memory_helpers.go` need matching evidence. `internal/agent/context_outcomes_test.go` covers long replies, out-of-order results, status-like output and fresh requests. For an end-to-end compression check, add two newer complete tool rounds and verify that the intended group was actually summarized. Otherwise the protected tail can make a broken recap look correct. Check the sent prompt as well as the final answer.
