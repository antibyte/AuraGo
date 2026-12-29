---
title: Clean up a streamed upload through its original folder handle
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-3761c6c4
scope: repo
status: active
src: agent
touches:
  - internal/desktop/AGENTS.md
  - internal/desktop/archive_write.go
  - internal/desktop/mutation_observer.go
  - internal/desktop/service_file_stream.go
  - internal/desktop/service_file_stream_test.go
  - internal/server/desktop_existing_directory_test.go
  - ui/AGENTS.md
  - ui/desktop_file_drop_scope_browser_test.go
  - ui/desktop_file_manager_async_instance_browser_test.go
  - ui/desktop_window_file_drop_test.go
---

## Decided

Keep an open handle to the staging directory during streamed desktop writes. Remove the temporary file relative to that handle on exit. Publish only through the original workspace path.

## Tried and ruled out

Checking the selected path again prevents a late publication but cannot clean up by that path after a move. A blocked reader and a real move on Linux left a temporary file in the renamed folder. Locking desktop mutations for the whole read would block unrelated file actions on a slow source.

## Watch out

Windows can deny moving a folder containing an open file. Verify cancellation and retry there. Run the concurrent move case on Linux as well.

In the code: internal/desktop/service_file_stream.go and TestDesktopFileStreamMovedFolderCleansStaging.
