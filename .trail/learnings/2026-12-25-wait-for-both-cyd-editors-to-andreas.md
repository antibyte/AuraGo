---
title: Wait for both CYD editors to be clean before leaving
author: Andreas
date: 2026-12-25
branch: main
cost: { minutes: 26, tokens: 38092 }
id: l-e93d1c76
scope: repo
status: active
src: agent
touches:
  - "ui/js/desktop/apps/cyd-creator-app.js#flushAll"
  - scripts/test-cyd-creator-shell.mjs
  - "ui/desktop_cyd_creator_browser_test.go#TestDesktopCYDCreatorLeaveDuringSaveBrowser"
---

## Decided
In CYD Creator, flushAll must reach a point where both editors are clean in the same project view. Check this after the joint await and repeat only successful flushes. Preserve the existing failure and discard choice.

## Tried and ruled out
Waiting once for Promise.all of the two savers looked sufficient because each saver drains its own edits. In the Chromium reproduction the code saver finished first, then CodeMirror accepted a keystroke while the layout PUT was held. Home disposed the debounce timer without a file PUT. The reverse order fails too.

## Watch out
A file save error on the second pass must return to the unsaved-changes dialog. Replaying a failed flush in the loop can hang the window. TestDesktopCYDCreatorLeaveDuringSaveBrowser exercises a real editor and scripts/test-cyd-creator-shell.mjs covers the opposite order, cancellation and beforeClose.
