---
title: "A turn of Aura that a reload cuts off is noticed before the page goes, not when it is hidden"
author: Andreas
date: 2026-12-25
branch: csd-P3
id: l-4f4606cb
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/code-studio/aura-session.js
  - ui/js/desktop/apps/code-studio/aura-conversations.js
  - ui/js/desktop/apps/code-studio/aura-composer.js
  - ui/code_studio_aura_lab_test.go
---

## Decided

A page that is loaded again notes at `beforeunload` that it is leaving. When the connection of the running turn breaks within the next ten seconds, the turn counts as cut off by the window and not as a broken connection. The number of that turn is kept in the browser, without any words, so that the conversation can say after the reload why it ended.

The mark wins over what the server has stored. The server also keeps a half answer of a turn whose reader went away, and that would otherwise look like a finished answer.

## Tried and ruled out

- Remembering the running turn at `pagehide` alone: the browser cuts a running request before that event, so by then the turn has already ended as "connection lost" and nothing is left to remember. It stays only as a second net.
- Asking the server whether a turn was cut: it does not record that.

## Watch out

- A browser test that navigates to the same address with rod's `MustNavigate` stops loading first. That aborts the request even before `beforeunload`, so the page cannot know that it goes. The test has to call `location.reload()` like a user does.
- A user can stay after the question of `beforeunload`. That is why the mark is only good for ten seconds.

In the code: `state.aura.leaving`, `AURA_LEAVE_MS`, `rememberAuraCut`, `AURA_MODEL.storedTurns`, `codeStudioAuraLab.again`.
