---
title: Keep retry reachable when a preview covers the file list
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-d8e3bd69
scope: repo
status: active
src: agent
touches:
  - ui/AGENTS.md
  - ui/css/desktop-app-file-manager.css
  - ui/desktop_file_manager_targeted_browser_test.go
  - ui/js/desktop/bundles/file-manager.bundle.js
  - ui/js/desktop/file-manager/actions-input.js
  - ui/js/desktop/file-manager/core-render.js
---

## Decided

Transfer focus before the compact preview hides a listing or disables its toggle because Chrome can otherwise send keyboard focus to the page. While a folder is unavailable, keep the retry button above the preview and keep its busy state through a pane rebuild. After recovery, wait for an explicit preview choice or for the window to become wide.

## Tried and ruled out

A visible bounding box and a button in the accessibility tree missed the real failure. Inline flex styles kept the retry laid out behind the preview. Hiding it in CSS alone stranded keyboard focus. Deriving compact visibility only from the saved preference and selection made the first click after a retry hide the list again.

## Watch out

Check the center with elementFromPoint and follow focus through the failure, retry and first click. Exercise the focused toolbar toggle as well as a selected row. Wait for the resized list to finish hiding before checking focus.

In the code: ui/js/desktop/file-manager/actions-input.js and TestFileManagerCompactPreviewRetryBrowser.
