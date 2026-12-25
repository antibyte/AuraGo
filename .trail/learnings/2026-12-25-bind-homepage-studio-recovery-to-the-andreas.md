---
title: Bind Homepage Studio recovery to the original page revision
author: Andreas
date: 2026-12-25
branch: main
cost: { minutes: 28, tokens: 702 }
id: l-c7463d28
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/homepage-studio-drafts.js
  - ui/js/desktop/apps/homepage-studio-builder.js
---

## Decided
Keep a draft tied to the document, its source file version and the full edit revision because one page generation spans multiple edits. An unknown base can only open as a new site because reusing a newly loaded version would bypass conflict detection. Check the revision again when accepting a recovery offer and wait for the editor to accept before transferring the IndexedDB record.

## Tried and ruled out
Checking the generation only when showing the prompt missed edits on the same page. Reusing the freshly loaded server version allowed a draft from an older revision to pass the normal save check. The site selector can already show the next site when the previous page flushes.

## Watch out
Exercise a retained restore button before and after autosave, check Undo and reopen a never-saved duplicate. Keep local-only filenames out of the list of server files used for ZIP and publish.
