---
title: Test archive collisions with an edited original and a pending folder refresh
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-953a7b8b
scope: repo
status: active
src: agent
touches:
  - documentation/desktop-api.md
  - documentation/desktop-file-picker.md
  - internal/desktop/AGENTS.md
  - internal/desktop/archive_write.go
  - internal/desktop/archive_write_test.go
  - internal/desktop/secure_open_special_test.go
  - internal/server/AGENTS.md
  - internal/server/desktop_handlers_archive.go
  - internal/server/desktop_handlers_archive_test.go
  - ui/AGENTS.md
---

## Decided

Treat the destination of a quick archive action as an unobserved write. Test with an existing archive and an edited source, then verify the bytes after both a name collision and extraction into the original folder. Require an observed version for replacement and refuse to replace a source even with that version. A folder at the destination needs the ordinary folder conflict so only a new name is offered.

## Tried and ruled out

A picker warning alone misses context menu actions and older clients without a precondition. Checking only the current extraction member would let earlier entries land before a later collision. A happy-path round trip with identical input bytes hid both data losses.

## Watch out

A listing refresh after writing may arrive after the user switches panes and edits the search. Check that the selected row and new filter survive. Fail the refresh while a navigation is outstanding in the other pane and then release that older navigation. Testing the active pane alone missed a silent empty listing.

In the code: internal/desktop/archive_write.go, internal/server/desktop_handlers_archive.go, ui/js/desktop/file-manager/lifecycle-export.js. Run TestDesktopArchiveWritesRequireObservedReplacements, TestArchiveExistingFileRejectsAllEntries, TestDesktopArchiveConflictBrowser and TestFileManagerMetadataRefreshInvalidatesPendingNavigationAndRendersSwitchedPaneBrowser.
