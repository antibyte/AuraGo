---
title: "A key in a long file was slow because of the page layout, not because the text was read"
author: Andreas
date: 2026-12-24
branch: csd-S0
id: l-7b9edfd4
scope: repo
status: active
src: agent
touches:
  - ui/css/code-studio-marks.css
  - ui/js/desktop/apps/code-studio/status.js
  - ui/js/desktop/apps/code-studio/editor-marks.js
---

## Decided
The Code Studio editor is laid out apart from the page, and tabs, notice and status bar are drawn once per frame. In a file of 20,000 lines a key went from about 13 to about 6 ms, because the editor measures itself on every change and that made the browser lay out the whole window.
Marks are kept by line number and only those beside a change are looked at one by one, because walking all of them made a new line cost several milliseconds more with 7,000 marks.

In the code: `contain: size layout` on `.cm-editor` in `ui/css/code-studio-marks.css`, `drawEditorState` in `status.js`, `moveMarks` in `marks-model.js`.

## Tried and ruled out
Looking for readings of the whole text: there were none per key, so removing them would have gained nothing.
Comparing one run before with one run after: a busy computer hid the gain completely. Only both versions in turn on the same machine showed it.

## Watch out
The browser tests read the interface from disk, not from the test program. Building it with replaced files proves nothing about an older state; put the older file on disk for the run and restore it.
Without symbols from a language server the lens rows scan the whole text once per typing pause, 18 to 30 ms at 20,000 lines.
