---
title: "Summary length limits are enforced by clipping, not by failing the job"
author: Andreas
date: 2026-12-28
branch: main
id: l-4e1638a4
scope: repo
status: active
src: agent
touches:
  - documentation/audits/2026-12-28-tubewatch-audit.md
  - documentation/manuals/de/45-tubewatch.md
  - documentation/manuals/en/45-tubewatch.md
  - documentation/tubewatch.md
  - documentation/tubewatch/plans/2026-11-29-contract.md
  - internal/agent/tubewatch_tool.go
  - internal/server/AGENTS.md
  - internal/server/server.go
  - internal/server/tubewatch_etag_test.go
  - internal/server/tubewatch_handlers.go
---

## Decided
- A TubeWatch summary that exceeds the chosen length is clipped deterministically: the TL;DR is cut to the character limit at a word boundary and the points to the maximum count. Too few points trigger exactly one corrective request, and a second short answer is accepted instead of failing the job.
- A timestamp past the known video duration is dropped and its point is kept; only non-integer or negative seconds remain an error.
- `promptLengthFor` is the single source of the limits for prompt and validation.

## Tried and ruled out
- Rejecting an over-long answer as `invalid_summary`: it costs up to three LLM calls per video and ends as `failed` plus a 10-minute manual cooldown for a summary that was usable.

## Watch out
- The duration is an estimate (last segment plus a 60-second buffer) unless a source reports the real length; a point at the very end can still lose its timestamp.

In the code: internal/tubewatch/prompt.go (promptLengthFor, parseSummary, promptClipWords, promptPointRetry, promptDurationBuffer), internal/tubewatch/worker.go (ask)
