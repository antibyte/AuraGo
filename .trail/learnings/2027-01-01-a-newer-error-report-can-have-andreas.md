---
title: A newer error report can have no execution behind it
author: Andreas
date: 2027-01-01
branch: main
id: l-f80d92cd
scope: repo
status: active
src: agent
touches:
  - ".github/workflows/security-gates.yml"
  - internal/agent/AGENTS.md
  - internal/agent/activity_capture.go
  - internal/agent/agent_loop.go
  - internal/agent/context_outcomes_test.go
  - internal/agent/reuse_policy.go
  - internal/agent/stream_text.go
  - internal/agent/system_prompt_build.go
  - internal/agent/vscode_bridge.go
  - internal/audit/ui_browser_ci_test.go
---

## Decided
Keep evidence of tool activity while assembling the model's copy of a conversation. A later reply with a detailed error and no tool result cannot supersede an earlier observation. Check for this before displaying or saving a new diagnostic on an explicit live check. A discarded draft is neither a failed tool call nor a reason to run an action twice.

## Tried and ruled out
A context recap and automatic recall initially looked responsible. Neither contained the old error. The model reproduced the structure of an older reply from ordinary visible chat, complete with a plausible traceback. The next reply then gave the newly written account more weight because it was newer. Asking for citations alone did not reveal the missing execution.

## Watch out
A tool result row can be a refusal. Its presence does not verify every statement in the response. A hidden user row may be a text-mode tool result. Compare the prepared request, actual dispatch, resulting artifact and published response independently. Keep the payloads private.

In the code: internal/memory/history.go, internal/memory/chat_sessions.go and internal/agent/agent_loop.go. Verify TestPromptHistoryDistinguishesQuotedDiagnostics and TestUnexecutedDiagnosticNeverBecomesEvidence.
