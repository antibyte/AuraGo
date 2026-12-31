# Pending system restores

## Purpose

Stage, validate and publish offline system restores with rollback and operator-visible results.

## Ownership

This package owns manifests, mapped destinations, rollback journals, staged Vault handoff and the order of the
desktop swap (`desktop.go`; file handling belongs to `internal/desktoprestore`). `cmd/aurago` owns process and data-directory locks; server handlers stage restores while the running process holds those locks.

## Local Contracts

- Portable SQLite entries under `data/.sqlite/` map only to known locations from the active configuration. Stage and recheck the approved destination before publication, reject duplicate targets, and include every resolved database directory in startup lock admission. Archived configuration cannot select a portable SQLite destination.

- Production callers acquire `aurago-data.lock` for active SQLite directories, the restore state directory and every validated restore destination before `Apply`, including cleanup. Keep locks for the process lifetime.
- Only SQLite destinations lock their own folder. Other destinations lock their base folder (configured prefix
  folder, or `data`), so no lock file lands inside a skill package; `cmd/aurago` removes such leftovers at start.
- `AffectedDataDirectories` is read-only and includes sealed rollback-journal destinations after interrupted publication. Invalid input returns the restore state directory and an error; normal rejection may run only after that directory is locked.
- Resolve mapped destinations from the active configuration. After configuration publication, acquire additional configured SQLite directory locks before opening databases. Use `config.LoadReadOnly` for preflight/validation so invalid YAML cannot write diagnostic copies before locking.
- Lock contention preserves pending files and DB/WAL/SHM bytes. Restore failures keep the existing rollback/result semantics. Never delete the original recovery copies to work around a lock failure.

- `StageWithChanges` optionally takes a `DesktopPayload`, which it moves to `desktop-payload.zip` in the pending
  directory. `data/.restore-*`, `data/.backup-tmp/`, any
  `.aurago-restore` folder and any `.restore-guard.json` are never restore destinations (`IsReservedPath`).
- `Apply` order: resolve, `desktoprestore.Prepare` (changes nothing live), file rollback copies, publish, desktop
  swap, result, `desktoprestore.Finish`. A failure rolls the desktop back before the files.
- A replaced CYD Creator or Game Maker database (active path, `data/<name>.db` or portable name) protects its data
  folder even without a payload: guard and `transactions/` moved aside.
- `ResolveDesktopRoots` comes from the active configuration. The pending tree records the roots only for comparison:
  if they differ on resume, files are rolled back, the restore stays pending and `Apply` returns
  `ErrDesktopRootsChanged`; startup reloads the configuration, locks its folders and applies once more.
- Desktop destinations are user folders and get no lock file; `AffectedDataDirectories` adds only the CYD Creator
  and Game Maker data folders.

## Work Guidance

Keep staging/validation separate from publication. Operator recovery guidance: `documentation/restore-locks.md`.

## Verification

Run `go test -p 1 ./internal/restorepending` and `go test -p 1 ./cmd/aurago -run 'TestStartupRestore|TestDataDirectoryLocks|TestRestoreFlowsPurgeBackup'`. Test locks on Windows and Linux, including directory aliases and shared data across installations.

## Child DOX Index

None.
