---
title: A browser opening chat must not change speech for other clients
author: Andreas
date: 2026-12-31
branch: main
cost: { minutes: 7, tokens: 13519 }
id: l-dab48167
scope: repo
status: active
src: agent
touches:
  - internal/agent/AGENTS.md
  - internal/agent/agent_dispatch_comm.go
  - internal/agent/agent_dispatch_comm_test.go
  - internal/agent/agent_loop_announcements.go
  - internal/agent/agent_loop_completion_test.go
  - internal/agent/game_maker_recovery_nudge_test.go
  - internal/agent/recovery_classifier.go
  - internal/agent/recovery_classifier_test.go
  - internal/agent/recovery_session.go
  - internal/tools/missions_v2_flow_next_run_test.go
---

## Decided
A browser opening the chat posts its saved speaker switch immediately. Keep that setting and the web voice command in the same browser session and snapshot it for the active turn. Other channels keep their operator setting.

## Tried and ruled out
Checking for a text-to-speech action in the audit missed the cause. The chat can synthesize its final text independently. A second client posting its own startup preference used to change that decision for an already open muted chat. Muting playback alone would still send the text to synthesis.

## Watch out
Test with two independent browser preferences, reverse the global default, then exercise the web voice command. A missing answer is not speech. In the code: internal/server/handlers_preferences.go, internal/server/chat_voice_output.go, internal/agent/voice_context.go. Verify TestWebSpeakerPreferencesStayInOneBrowser and TestWebChatUsesTheRequestSpeakerMode.
