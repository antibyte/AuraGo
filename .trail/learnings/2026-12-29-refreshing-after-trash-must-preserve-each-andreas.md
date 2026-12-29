---
title: Refreshing after Trash must preserve each window search
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-b53379c8
scope: repo
status: active
src: agent
touches:
  - ui/AGENTS.md
  - ui/desktop_file_manager_targeted_browser_test.go
  - ui/js/desktop/bundles/file-manager.bundle.js
  - ui/js/desktop/file-manager/actions-input.js
  - ui/js/desktop/file-manager/actions-operations.js
  - ui/js/desktop/file-manager/core-render.js
  - ui/js/desktop/file-manager/lifecycle-export.js
  - ui/js/desktop/file-manager/preview-panel.js
---

## Decided
After a successful move or Trash action, update the directories of all open local panes in place. Drop missing selections and refresh the preview only when its displayed selection or metadata changes. Empty an unreadable directory after a full refresh because the operation may have moved the directory itself.

## Tried and ruled out
A successful Trash receipt and a correct listing after reopening hid the regression. In the actual Desktop, removing the last matching search results brought back all unrelated files. Reopening the current path clears the search and skips the other half of a split window. Targeted save and rename tests went through a different path and passed. Refreshing just the rows then left a removed file in the open preview.

## Watch out
Test through the Desktop callback shared with undo and redo. Use two filtered windows and split directories, then select another item while an older excerpt is pending. Recreating the preview for every unrelated change would interrupt playback. A failed metadata update alone does not mean a directory disappeared.

In the code: ui/js/desktop/file-manager/lifecycle-export.js, ui/js/desktop/file-manager/preview-panel.js, ui/desktop_file_manager_targeted_browser_test.go. Run TestFileManagerRefreshKeepsFilteredWindowsBrowser with browser smoke enabled.
