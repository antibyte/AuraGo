---
title: "Language servers in Code Studio: what they ignore and what the merge library loses"
author: Andreas
date: 2026-12-24
branch: csd-2C
id: l-15b5e34f
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/bundles/code-studio.bundle.js
---

## Decided

- Rows for the numbers of references are reserved when the symbols are known and a server may come. An answer then only fills
  a row, so the code never moves.
- `textChanges` in `tab-doc.js` applies its own result and compares it with the wanted text. When they differ it replaces the
  whole part that differs.
- Tests answer with recordings of real servers (`ui/testdata/code-studio-lsp/`), not with invented answers.

## Tried and ruled out

- Trusting the difference of the CodeMirror merge library alone. With an empty first line followed by an empty line it can
  lose a line break: 6 of 1500 random edits gave a wrong text.
- Correcting jumps of the scroll position in the rows for references. In long files with word wrap the text moves a little
  after a jump and scrolling up, but CodeMirror's guess for the height of wrapped lines does that. Without word wrap it
  is 0 px, with and without rows.

## Watch out

- A server ignores a setting with a wrong name without a word. Check a new setting against the real server.
- clangd offers no outgoing calls and answers with "method not found", although it announces the call hierarchy.
