---
title: "A desktop app file is checked on its own when it is requested, and exactly the checked bytes are served"
author: Andreas
date: 2026-12-24
branch: claude/peaceful-wilbur-4f035c
cost: { minutes: 52, tokens: 491675 }
id: l-bedc4e94
scope: repo
status: active
src: agent
touches:
  - internal/desktop/service_integrity.go
---

## Decided
A request for one file of a signed desktop app checks the signature of the app's file list and hashes only that file. The bytes that were hashed are the bytes that are sent; the file is not opened a second time. Pages that carry their scripts inside them read those scripts through the same check.

The check of the whole app stays where the desktop collects its app list. A refused file drops the remembered app list, so the desktop still marks the app as broken.

Measured on Windows for one 50 KB file: with 200 other files of 500 KB from 566 ms down to about 1.3 ms, with 10 small ones from 19 ms down to about 1 ms.

## Tried and ruled out
- Remembering a good result by file size and time: a changed file can get its old time back, every request would still have to look at every file, and an app reinstalled under the same name needs extra care.
- Checking only the requested file and then serving it the old way: a changed script would still go out inside the page, because the page handler read it from disk by itself.

## Watch out
- Unchanged files of a damaged app are now served. Only the changed, missing or unlisted file is refused.
- Whoever merges changes to the script inlining has to keep the checked reader; the focused test fails otherwise.
- On Windows a different spelling of the folder still skips the check. That was so before this change.

In the code: `OpenSignedApp`, `SignedAppFiles.Read` in `internal/desktop/service_integrity.go`; `checkDesktopFile`, `desktopFileReader` in `internal/server/desktop_signed_files.go`; test `TestDesktopSignedAppServesOnlyCheckedFiles`. Spellings that skip the check: `/files/desktop/apps/<id>/...`, `Apps./<id>/...`, `Apps/<id>./...`.
