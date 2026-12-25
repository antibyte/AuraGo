---
title: "The file list of Code Studio: who waits for it and who drops it"
author: Andreas
date: 2026-12-25
branch: csd-2K
id: l-0fa9b2e3
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/code-studio/project-index.js
  - ui/js/desktop/apps/code-studio/tests-find.js
---

## Decided

- The list of files (`project-index.js`) comes from `GET /files/list` in pieces and can be searched while it grows. Whoever needs the whole
  list (projects, tests) must await `refreshProjectIndex()`, also on a read-only desktop: the old reason not to wait there (a command had to run) is gone.
- The first question for the list registers its clean-up (`watchIndex`), not the event `workspace`: that event comes only when a window
  has finished starting, and Ctrl+P works before that.

## Tried and ruled out

- "The test opens the next window too fast": waiting longer after the close did not help, the list was never dropped.
  `instance.indexWatched` was not set, which only a recording of the timer showed.

## Watch out

- Two branches that rename a helper and call the old name merge without a conflict, because all parts are one closure. Check the built
  bundle for unknown names after every merge.
- A test that fails only under load was a real fault of the product in this case too.
