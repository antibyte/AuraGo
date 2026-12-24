---
title: "Two parts of a desktop app must not use the same function name, the later one silently wins"
author: Andreas
date: 2026-12-24
branch: code-studio-dream
id: l-924c472e
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/code-studio/names.test.cjs
---

## Decided
All parts of a bundled desktop app share one function scope. When two parts were built separately and both added a helper of the same name, the bundle built without any warning, each part passed its own tests, and after the merge the undo notice failed inside the other part's code. Helpers therefore carry the name of their part, and a test reads all parts and names every pair.

In the code: `noticeHost` existed in `document-notice.js` and `undo-notice.js` of Code Studio; now `undoNoticeHost`. The check is `ui/js/desktop/apps/code-studio/names.test.cjs`.

## Tried and ruled out
Looking for the fault in the new focus handling of the notice: the error only appeared there, "Cannot read properties of undefined (reading 'hosts')" came from the other function.

## Watch out
Two constants of the same name break the whole bundle at once, two functions do not. Other bundled apps have no such check.
