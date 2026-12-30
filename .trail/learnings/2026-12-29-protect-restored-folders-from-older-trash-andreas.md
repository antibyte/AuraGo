---
title: Protect restored folders from older Trash actions
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-f11bb549
scope: repo
status: active
src: agent
touches:
  - internal/desktop/AGENTS.md
  - internal/desktop/archive_write.go
  - internal/desktop/service_file_stream.go
  - internal/desktop/service_file_undo.go
  - internal/desktop/service_file_undo_test.go
  - internal/desktop/service_files.go
  - internal/desktop/service_storage_source.go
  - internal/desktop/service_trash.go
  - scripts/AGENTS.md
  - scripts/test-desktop-file-history.mjs
---

## Decided

Cancel a Trash redo on a successful write into a restored directory because the directory keeps its file identity when a second client adds a child. Invalidate the affected receipt under the existing mutation lock. Clear browser redo after confirmed writes or an interrupted transfer with an uncertain local result. Stop a busy batch after its current request.

## Tried and ruled out

A pinned file handle detected replacement of a file but left a folder containing a new file eligible to go back to Trash. Changing only the toolbar left the original receipt usable in another tab. The observation callback also runs on rejected mutations.

## Watch out

Restore a folder in one tab and create a nested file in another. The old redo must fail without moving the folder. Repeat with a sibling sharing its name prefix and with a rejected write. Both should retain their receipts. Use a standard library ZIP with an explicit directory member for the extraction case, since a writer that skips empty directories would exercise no change.

In the code: internal/desktop/service_file_undo.go and TestTrashReceiptProtectsRestoredContents.
