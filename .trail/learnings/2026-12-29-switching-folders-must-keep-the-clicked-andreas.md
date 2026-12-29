---
title: Switching folders must keep the clicked row under the pointer
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-7ae0d4e2
scope: repo
status: active
src: agent
touches:
  - internal/server/AGENTS.md
  - internal/server/desktop_media_handlers_test.go
  - ui/AGENTS.md
  - ui/css/desktop-app-file-manager.css
  - ui/desktop_file_manager_targeted_browser_test.go
  - ui/js/desktop/bundles/file-manager.bundle.js
  - ui/js/desktop/file-manager/actions-input.js
  - ui/js/desktop/file-manager/core-render-components.js
  - ui/js/desktop/file-manager/core-render.js
  - ui/js/desktop/file-manager/lifecycle-export.js
---

## Decided
Keep the shared search field in a stable pane header when two folders are visible. Synchronize its value and the active tab labels in place. Check previews with a real route and a real pointer sequence.

## Tried and ruled out
A click dispatched by a script kept selecting the correct row. A real press and release landed on different elements because revealing the filter displaced the row. Moving the search below the list fixed the first row but obscured the last row of a scrolled folder. A test double for a nonexistent text route also let the delayed response test pass while actual previews failed.

## Watch out
Cover both ends of a scrolled split view. A passing image or simulated media preview says nothing about local text or audio delivery. The local download route honors ranges with a whole-file ETag and requires Desktop read access. Storage previews use their own content route and need the selected child item identity.

In the code: ui/js/desktop/file-manager/core-render.js, ui/js/desktop/file-manager/core-render-components.js, internal/server/desktop_handlers_files.go. Run TestFileManagerPaneNavigationLabelsBrowser, TestFileManagerPreviewRoutesAndQuickLookBrowser and TestDesktopDownloadTextPreviewRanges.
