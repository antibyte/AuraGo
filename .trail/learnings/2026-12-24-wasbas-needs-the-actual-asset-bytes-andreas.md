---
title: WasBas needs the actual asset bytes even before a project is saved
author: Andreas
date: 2026-12-24
branch: main
id: l-1a5fb510
scope: repo
status: active
src: agent
touches:
  - internal/testutil/game_assets.go
  - ui/js/desktop/apps/wasbas/wasbas-export.js
---

## Decided
Resolve Game Maker resources when a WasBas draft is created or an editor insertion succeeds. Keep the actual bytes and pack notices in the preview until the user saves or exports. A preview can be the only copy of a program, and the receiving device can have no Studio installation.

## Tried and ruled out
A successful search and compiler check were insufficient evidence that a package was usable. A real airplane was listed and its model was readable, yet its thumbnail failed in the browser fixture. The test pack omitted a preview format that the release already carried. Changing the catalog or guessing a fallback path would have hidden the mismatch.

## Watch out
A sprite's base pose can be a single frame even when its action spans several sheets. Repeated frame IDs are meaningful. Test the order and dimensions of a real clip as well as file presence, then open the actual exported player.

In the code: internal/testutil/game_assets.go stages the WebP thumbnails. TestWasBasLibrary covers the cross-sheet boar clip. TestWasBasLibraryBrowser checks the downloaded package before and after saving the project.
