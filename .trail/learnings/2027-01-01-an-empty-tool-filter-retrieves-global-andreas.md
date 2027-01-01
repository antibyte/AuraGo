---
title: An empty tool filter retrieves global learned rules
author: Andreas
date: 2027-01-01
branch: main
cost: { minutes: 24, tokens: 62148 }
id: l-217f8b00
scope: repo
status: active
src: agent
touches:
  - internal/agent/agent_loop.go
  - internal/agent/context_outcomes_test.go
  - internal/agent/agent_dispatch_comm.go
  - internal/agent/skill_execution_outcome_test.go
---

## Decided

Ask for learned recovery advice only when this run has an outstanding tool failure. Match the tool and normalized failure before ranking. Clear both the hint and the feedback list when recovery ends.

## Tried and ruled out

A retrospective with no tool calls received advice about invalid input even when the previous lookup had succeeded. Filtering by the tools in the run alone still admits other failures of the same tool. Limiting the number of rules before matching the failure can also hide the relevant one. Changing the summary wording cannot remove a rule added separately to the system prompt.

## Watch out

An empty tool filter means global results. Keep that behavior for callers that actually want a global list. Verify the prompt before the first tool call, during recovery and after success, with both streaming modes. A lookup can fail for a different reason when a human-facing listing excludes built-ins, so verify availability through the name registry.

In the code: `GetLearnedRulesForTools`, `normalizedToolErrorKey`, `TestRecoveredAttemptReachesModelAndFinalHistory`, `TestBuiltinSkillManualLookupDistinguishesMissingSkill`.
