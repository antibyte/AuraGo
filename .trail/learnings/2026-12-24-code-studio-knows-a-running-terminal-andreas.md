---
title: "Code Studio knows a running terminal program from the prompt, not from the server"
author: Andreas
date: 2026-12-24
branch: csd-F
id: l-adc3c68f
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/code-studio/terminal-model.js
  - ui/js/desktop/apps/code-studio/terminal-connection.js
---

## Decided
- Whether something runs is worked out in the page (`terminal-model.js`): Enter starts it, a prompt of the same shape as before ends it. Stop, the free shell for a run and leaving a workspace all ask `terminalIsBusy`.
- The name of the command is taken from the keys, not from the screen: the echo arrives after Enter, and `exit` looked like a broken connection.

## Tried and ruled out
- Reading the typed line from the screen alone: two prepared commands in a row ran together, because the first had not been echoed yet.
- `showCursorImmediately`: the vendored xterm 6.0.0 does not know the option. Writing `ESC[?47l` once after `open()` shows the cursor before the first focus.
- `ESC[?1049l` before a new shell on an old screen: outside a full-screen program it moves the cursor to the top and the new shell writes over the old text.

## Watch out
- A shell in line mode shows no end of a program, so nothing can be stopped there and only half a line is known.
