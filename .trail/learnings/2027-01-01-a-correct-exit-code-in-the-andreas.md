---
title: A correct exit code in the answer can hide a missing code in the recap
author: Andreas
date: 2027-01-01
branch: main
id: l-36197fb1
scope: repo
status: active
src: agent
touches:
  - internal/agent/AGENTS.md
  - internal/agent/context_outcomes_test.go
  - internal/agent/summary_prompt_safety.go
  - internal/memory/AGENTS.md
  - internal/memory/chat_sessions_test.go
  - internal/memory/history.go
---

## Decided
Check the helper summary separately from the answer. Preserve a reported exit code even for a successful process and distinguish a refused start from a failed run. Applying a missing-result notice to a history copy must also be idempotent when the model echoed the notice in a previous reply.

## Tried and ruled out
A successful answer giving the right exit code can mask a lossy recap. The helper kept two nonzero codes but repeatedly dropped the explicit zero. A follow-up asking only for reported codes then marked it unknown. The same examples with an explicit instruction to retain reported codes preserved zero and both nonzero codes, while the refused start remained without a code.

## Watch out
A stored reply can itself start with the evidence label. Prepending it again changes the comparison with the archive and amplifies the label in later prompts. Preserve the stored text.

In the code: internal/agent/summary_prompt_safety.go and internal/memory/history.go. Check TestRecapDistinguishesOldFailuresFromCurrentEvidence and TestPromptHistoryDistinguishesQuotedDiagnostics.
