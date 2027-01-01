---
title: A recap can repeat every correct value and still reverse the conclusion
author: Andreas
date: 2027-01-01
branch: main
id: l-842ea2c1
scope: repo
status: active
src: agent
touches:
  - internal/agent/agent_memory_helpers.go
  - internal/agent/context_outcomes_test.go
  - internal/agent/history_compression_coordinator_test.go
  - internal/agent/summary_prompt_safety.go
---

## Decided
Check the conclusion about which observation still holds when testing summary quality. An unverified later report can quote an older result correctly and still wrongly declare that observation obsolete. Require a later verified check of the same target and operation when both writing and reading recaps.

## Tried and ruled out
A missing-result notice alone and tests for exact identifiers, failed attempts and final values all passed while the model accepted a fictional replacement for the verified value. A paired test asked directly whether the second report changed the first observation. This exposed the contradiction.

## Watch out
Put two complete unrelated tool rounds after the disputed turn. Plain control messages alone leave the newest tool rounds protected, which can keep the disputed report outside the helper transcript. Inspect the selected range as well as the response.

In the code: internal/agent/summary_prompt_safety.go, internal/agent/agent_memory_helpers.go and TestRecapsDoNotPromoteANewerUnverifiedClaim in internal/agent/context_outcomes_test.go.
