---
title: Count repeated checks against the work they actually inspect
author: Andreas
date: 2027-01-01
branch: main
id: l-8ee86a02
scope: repo
status: active
src: agent
touches:
  - ".github/workflows/security-gates.yml"
  - internal/agent/AGENTS.md
  - internal/agent/tool_recovery_state.go
  - internal/agent/tool_recovery_state_test.go
  - internal/audit/ui_browser_ci_test.go
  - internal/security/AGENTS.md
  - internal/security/egress_browser_test.go
  - internal/server/AGENTS.md
  - internal/server/desktop_chat_annotations_test.go
  - internal/server/desktop_handlers_chat.go
---

## Decided

Count repeated checks against the version being checked. A scene save changes the subject of validation even when the argument list is empty. Draft screenshots observe a separate preview. The decision to grant fresh checks must come from the tool outcome.

## Tried and ruled out

A live Studio run validated, saved scenes, validated again, then saved different scenes. The third validation was blocked as identical. The screenshot next in the batch was never run. Retrying screenshots with different arguments then produced genuine input errors, which obscured the original cause. Raising the global duplicate threshold would also let unchanged projects spin for longer.

## Watch out

Dry runs can return ok with no preview. Plan changes, read calls, rejected edits and saved film checks do not prove a new draft preview exists. Exercise both the changed and unchanged paths, and look at the first skipped call in a batch.

In the code: internal/agent/tool_recovery_state.go, internal/storymaker/studio.go, TestStorymakerChecksTrackSavedChanges and TestGameMakerDuplicateBuildTracksSourceWrites.
