---
title: A folder that failed to load must not accept delayed writes
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-33f3f245
scope: repo
status: active
src: agent
touches:
  - ui/AGENTS.md
  - ui/desktop_file_manager_async_instance_browser_test.go
  - ui/desktop_file_manager_targeted_browser_test.go
  - ui/js/desktop/bundles/file-manager.bundle.js
  - ui/js/desktop/bundles/main.bundle.js
  - ui/js/desktop/core/desktop-file-drops.js
  - ui/js/desktop/file-manager/actions-input.js
  - ui/js/desktop/file-manager/actions-operations.js
  - ui/js/desktop/file-manager/advanced-actions.js
  - ui/js/desktop/file-manager/core-render-components.js
---

## Decided

Treat the last failed folder listing as a blocked destination, even when the initiating action already has an open dialog. Only a successful read reopens the folder. Bind a desktop cloud paste that waits for the destination to the original navigation.

## Tried and ruled out

Clearing stale rows on a failed refresh looked safe until moving an open folder to the trash left an empty-looking pane that still offered file creation. Some writes can recreate missing parent folders. Checking the active pane or matching the path at completion alone also failed when a different folder loaded or the user navigated away and back.

## Watch out

A legitimate empty folder must remain writable. Keep retry, filters and history available when a folder fails, preserve the clipboard on cancellation, and leave the other pane usable. A prompt belongs to the original directory even when another window has focus.

In the code: ui/js/desktop/file-manager/lifecycle-export.js, ui/js/desktop/core/desktop-file-drops.js. Verify TestFileManagerUnavailableDirectoryBrowser, TestFileManagerCloudPasteWaitsForTargetBrowser and TestFileManagerAsyncActionsStayWithOriginBrowser.
