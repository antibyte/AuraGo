---
title: A completion marker can hide an image that was already generated
author: Andreas
date: 2026-12-26
branch: main
id: l-a6b8730c
scope: repo
status: active
src: agent
touches:
  - internal/agent/agent_loop.go
  - internal/agent/agent_loop_announcements.go
  - internal/agent/agent_loop_retry.go
  - internal/agent/tool_outcome.go
---

## Decided
An empty chat bubble can follow a successful image generation. In two consecutive runs the gallery file and the matching inline Markdown were already present. The short answer was saved as internal when the agent asked for a completion signal. The model then returned only the marker, which disappeared during cleanup. Check tool success and the last two model replies together before considering another generation.

## Tried and ruled out
A retry for an empty provider reply already ran before one of the valid answers. More retries would still lose the answer at the later confirmation and might repeat a paid action. Replaying a tool fixture with its output already isolated also gave misleading results because dispatch applies isolation itself.

## Watch out
In the code: internal/agent/tool_outcome.go has the successful result before context compression. Match its web_path independently of the caption. In internal/agent/agent_loop_retry.go keep confirmation local to the pending answer and never search hidden history. TestAgentLoopPostToolCompletion exercises this with a raw tool fixture in both modes.
