---
title: "Whether a desktop file belongs to a signed app is decided by where it really lies, not by its path text"
author: Andreas
date: 2026-12-24
branch: claude/vigorous-lumiere-acc4b9
cost: { minutes: 2, tokens: 14716 }
id: l-843ceb16
scope: repo
status: active
replaces: l-bedc4e94
src: agent
touches:
  - internal/desktop/service_integrity.go
  - internal/server/desktop_signed_files.go
---

## Decided
Whether a requested desktop file belongs to a signed app is decided by where the file really lies, not by the text of its path. The exact text `Apps/<id>/` is only a shortcut that needs no look at the disk. Every other path is followed through its links, and the folder directly inside `Apps` is compared with the folders of the installed apps by file identity.

The reason: the check compared text while the file server opens through the file system. On Windows `apps/`, `Apps./`, a short name such as `MY-LON~1` or a junction reached the same changed file and got status 200. On Linux a symlink did.

Unchanged files are still served through a link or another spelling. People create links inside the workspace on purpose, so only the changed or unlisted file is refused.

What stays from the earlier decision: one request checks the signature and only the requested file, the bytes that were hashed are the bytes that are sent, and nothing is remembered between requests. The whole app is still checked where the desktop collects its app list. Unchanged files of a damaged app are served.

The price, measured on Windows for one 50 KB file on a busy machine: a signed file costs the same as before (about 1 ms), an ordinary file about 0.9 ms instead of 0.4. A file in a folder of `Apps/` that has no database row costs about 1.2 ms with 3 installed apps and 4 ms with 30, because its folder is compared with every app.

## Tried and ruled out
- Remembering a good result by file size and time: a changed file can get its old time back, and an app reinstalled under the same id needs extra care.
- Comparing the names without regard to case, dots or short names: on Linux `apps/` beside `Apps/` is an ordinary folder that would be refused, and links would still slip through.
- Always asking Windows for the final path: some volumes, RAM disks for example, cannot answer, and every file there would be refused. It is only asked when the path holds a link.
- Refusing every spelling that is not exact: this breaks links people made themselves.
- Refusing every folder in `Apps/` without a database row: the agent and the user can write such folders by hand, and the built-in `nasscad` has no row on purpose. That is a product decision, not a bug fix.

## Watch out
- Hard links stay open. A hard link is a second real name of the same file, and nothing in the path shows it.
- A folder that is swapped for a link between the check and the moment the file server opens the path is served unchecked. Left open on purpose: whoever can do that can also copy the file into `Documents/`. The cheap fix, refusing every link into `Apps/`, would break links people made themselves.
- An app installed under the id of a built-in app is never checked, because the lookup finds the built-in one first. Proven with `findit`, not fixed here.
- Other spellings of `Widgets/` still skip the widget check on Windows.
- The file server opens the literal request path, while the normalized path is decoded a second time. Both have to be checked, or a folder with a percent sign in its name gets around the check.
- Ordinary pages also put their scripts inside the page. Those scripts go through the same check, because the script may be a link into an app. Whoever merges changes to that code has to keep the checked reader.

In the code: `OpenSignedApp`, `appBehindPath`, `realDesktopPath`, `VerifyWidgetIntegrity` in `internal/desktop/service_integrity.go`; `FinalPath` in `internal/fileutil`; `checkDesktopFile`, `desktopFileReader` in `internal/server/desktop_signed_files.go`; test `TestDesktopSignedAppServesOnlyCheckedFiles`. The symlink cases need Linux or the symlink right on Windows.
