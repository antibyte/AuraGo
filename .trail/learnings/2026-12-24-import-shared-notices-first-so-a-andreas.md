---
title: Import shared notices first so a failed media upload cannot block export
author: Andreas
date: 2026-12-24
branch: main
id: l-6b57bdb7
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/wasbas/wasbas-project.js
  - ui/js/desktop/apps/wasbas/wasbas-export.js
  - scripts/wasbas/test-desktop-projects.mjs
---

## Decided
Validate the complete pending Game Maker import before uploading to a saved project. Create the shared pack notice before its media, and reuse equal existing bytes on retry.

## Tried and ruled out
Checking the size only on export worked for ordinary files because the user could deselect them. Imported files are locked in the export list. One extra import could leave no valid selection. In a failed upload test, sending the image first left an image without its mandatory notice and blocked later exports.

## Watch out
A network failure does not establish whether an upload reached disk. Automatic deletion could remove a file now shared with another asset or edited by the user. An unused notice can safely be reused. Count only new bytes in addition to the already mandatory files.

In the code: wasbas-project.js importAssets, wasbas-export.js and node scripts/wasbas/test-desktop-projects.mjs. TestWasBasLibraryBrowser checks exports before and after the first named save.
