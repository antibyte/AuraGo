---
title: Game Maker can retry a later stalled reply after a successful tool call
author: Andreas
date: 2026-12-23
branch: main
id: l-2fbf48c7
scope: repo
status: active
src: agent
touches:
  - internal/agent/agent_loop.go
  - internal/agent/game_maker_repetition.go
  - internal/agent/stream_idle_retry_test.go
  - internal/agent/tool_outcome.go
  - internal/server/game_maker_service.go
  - internal/gamemaker/service.go
  - ui/js/desktop/apps/game-maker-studio.js
---

## Decided
Renew the Game Maker stream retry after a confirmed successful tool step. A real job stalled twice with a successful file write between the two interruptions. The first retry worked, yet the next request failed immediately on its first stall because the retry flag lasted for the entire job.

## Tried and ruled out
A shorter reproduction with two silent streams and one write failed on the third request. Extending the overall job deadline would leave that failure intact. Treating every chunk or tool attempt as progress would let incomplete replies or blocked tools earn more requests.

## Watch out
A stream stall wraps the same deadline error as other timeouts. Check the specific cause. Replaying a model failure as a preview diagnostic offers to fix working code and passes the transport message back to the model.

In the code:
- internal/agent/agent_loop.go and game_maker_repetition.go own the retry. TestIsolatedStreamIdleRetry checks dispatch count and preserved results.
- internal/gamemaker/service.go keeps the failure on job_status. TestStreamIdleTimeoutJobEvents checks that real game diagnostics remain separate.
