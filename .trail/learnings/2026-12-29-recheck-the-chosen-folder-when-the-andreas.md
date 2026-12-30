---
title: Recheck the chosen folder when the upload writes its bytes
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-8657b579
scope: repo
status: active
src: agent
touches:
  - internal/desktop/AGENTS.md
  - internal/desktop/mutation_observer.go
  - internal/server/AGENTS.md
  - internal/server/desktop_handlers_archive.go
  - internal/server/desktop_handlers_files.go
  - internal/server/desktop_storage.go
  - internal/server/desktop_storage_transfer.go
  - ui/AGENTS.md
  - ui/desktop_file_manager_async_instance_browser_test.go
  - ui/js/desktop/bundles/file-manager.bundle.js
---

## Decided

Making an upload to a selected folder must require that folder at the moment of writing. Keep recursive creation available to clients that explicitly create a new path. Carry the folder requirement on the request context, through stream staging and the existing desktop mutation lock.

## Tried and ruled out

The picker can refuse a stale selection, but pausing a multipart upload after the file header, moving the parent and continuing still produced a successful write into a newly recreated folder. Checking the path before reading the body leaves the same gap. Removing recursive parent creation everywhere would also break intentional imports to new paths.

## Watch out

The shell supplies its own host import callback, so testing only the fallback input misses the usual path. An explicitly selected workspace root is a valid empty path. A streamed move also needs to keep the original file on error and report a safe message without a host path.

In the code: internal/desktop/mutation_observer.go, internal/server/desktop_existing_directory_test.go and ui/js/desktop/core/file-dialog-runtime.js. Exercise TestDesktopUploadDoesNotRecreateMovedDirectory, TestDesktopStorageMissingDestinationKeepsSource and TestFileManagerAsyncActionsStayWithOriginBrowser.
