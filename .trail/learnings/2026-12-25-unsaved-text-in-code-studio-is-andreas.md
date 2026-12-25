---
title: "Unsaved text in Code Studio is kept per browser tab, and whoever waits after a question asks again"
author: Andreas
date: 2026-12-25
branch: csd-1R
id: l-6958ab05
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/code-studio/closing.js
  - ui/js/desktop/apps/code-studio/drafts.js
  - ui/js/desktop/apps/code-studio/session.js
  - ui/js/desktop/apps/code-studio/desktop-files.js
  - ui/js/desktop/apps/code-studio/viewer-source.js
---

## Decided

- Every tab of the browser keeps copies of unsaved text of its own. With one shared copy, two browser tabs with the same file would
  write over each other's text without a word. Two windows on one page share a copy, the last typed text wins.
- Whoever asks about unsaved text and then waits (a save, a connection, a request) compares the text again after the wait. Somebody
  types on meanwhile, and that text was never part of the answer.
- A file from the desktop that is dropped on a window with an SSH folder opens in another window. The path belongs to this computer;
  the same path on the other computer can be a different file.
- Copies of a workspace that the server no longer has stay up to 30 days instead of going at once: the text may be the only one left.

In the code: `closing.js` (`textMayGo`), `drafts.js`, `desktop-files.js` in `ui/js/desktop/apps/code-studio/`.

## Tried and ruled out

- Asking once before the wait: text typed during a slow save or connection was lost.
- Keeping the session only in `localStorage`: two browser tabs overwrote each other's list of tabs. Now `sessionStorage` is read
  first. When it cannot be written any more it is removed, because an old copy there hides the newer one.
- Letting a dropped file wait until all tabs are back: one slow file held up everything. It waits only until the tabs are known.

## Watch out

- A test that plants a session in `localStorage` and reloads the same browser tab sees the tab's own copy, not the planted one.
  Remove the `sessionStorage` entry first.
- A new way to look at a file (picture, page beside the text) needs two questions: does it read the file over typed text, and does
  the way back ask. Both were missing for SVG files when the viewers came in.
- Single keys of 70 to 160 ms while typing in 20,000 lines also occur without the copies. Compare several runs with the state before
  before blaming a change.
