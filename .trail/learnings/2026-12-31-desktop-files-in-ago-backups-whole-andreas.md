---
title: "Desktop files in .ago backups: whole projects, a budget instead of a failure, and no lock files in restored folders"
author: Andreas
date: 2026-12-31
branch: desktop-backup
id: l-1f6bc235
scope: repo
status: active
src: agent
touches:
  - internal/desktopbackup/collect.go
  - internal/desktoprestore/plan.go
  - internal/restorepending/lock_dirs.go
  - internal/server/backup_desktop_pins.go
---

## Decided
- A full budget, an unreadable file or a missing project never fails the backup. It is left out, counted and shown.
- CYD Creator and Game Maker projects are all or nothing in the archive and are swapped as whole folders, because a mix of old and new files would not match the restored database.
- Restore renames through `.aurago-restore/<id>/{new,old}` in each folder, so a crash can go forward or back without copying large files again.
- A 30-day guard file stops the startup sweeps of both apps after a restore: they delete everything the restored database does not know.

## Tried and ruled out
- A lock file in every restored folder: it became part of bundled skill packages (Game Maker skills off), and on Windows the held file made the next backup fail. Only database folders and base folders are locked.
- Decoding config.yaml into a map of maps: real files have top-level lists, the error was swallowed and the local folders were lost. Test with `config_template.yaml`, not with a small config.

## Watch out
- Only two real instances showed the lock, config and "new game without files" problems: create, change, import, restart, create again, then import on an instance with another desktop folder.
- A restored config brings the port of the other instance. On one machine stop the first one before the second restarts.
- Photos, Music and Videos outside the desktop folder are not in the backup yet.
