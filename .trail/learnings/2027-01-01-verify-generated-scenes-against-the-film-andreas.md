---
title: Verify generated scenes against the film and the model limits
author: Andreas
date: 2027-01-01
branch: main
id: l-60e0e6c6
scope: repo
status: active
src: agent
touches:
  - ".github/workflows/security-gates.yml"
  - internal/audit/ui_browser_ci_test.go
  - internal/security/AGENTS.md
  - internal/security/egress_browser_test.go
  - internal/server/AGENTS.md
  - internal/server/desktop_chat_annotations_test.go
  - internal/server/desktop_handlers_chat.go
  - internal/server/homepage_design_handlers.go
  - internal/server/homepage_handlers.go
  - internal/server/homepage_handlers_test.go
---

## Decided

Check the requested scene count against the job outcome, open checks and exported frames. Match the per-call completion counters to the stream finish reasons before changing an authoring budget. The catalog author can write structured scenes and code, and needs the same bounded headroom as the free author.

## Tried and ruled out

A second pass gave every scene another turn but repeatedly hit the identical output ceiling. Valid dry runs and a successful export still left a film made entirely of fallback title cards. More retries would spend the same budget again. A sharp cut preserves the sum of the durations when a crossfade would shorten it.

## Watch out

A revision request carries an instruction and no new duration. Resolving the default in the queue silently replaced the saved goal in the actual prompt. Check the revision through the HTTP handler as well as the worker.

In the code: internal/server/storymaker_agent.go, internal/server/storymaker_agent_handlers.go and TestStorymakerAgentReviseUsesProjectLength. The authoring budget is covered by TestStorymakerAgentOutputTokens.
