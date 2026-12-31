# Desktop restore

## Purpose

Apply the desktop part of a backup to the live folders without losing a file of the user, also across crashes.

## Ownership

`WritePayload`/`OpenPayload`, `Classify`, `Changes.CheckSpace`, `Prepare`, `Swap`, `Rollback`, `Result`, `Finish`, `UnknownProjects`.
`internal/desktopbackup` owns the archive layout and index; `internal/restorepending` owns when these run.

## Local Contracts

- Nothing of the user is deleted. Replaced items go to `<root>/.aurago-restore/<id>/old`, occupants of a place that
  must be free to `conflict/`. `Finish` removes only the folders of earlier restores marked `finished`, never one
  that holds a mounted file system.
- One restore folder and journal per distinct root; roots may be identical or nested. Destinations are unique
  absolute paths: a project wins over single files, a root or protected file is never moved.
- `moves.jsonl` is sealed and published by a rename before the first move. No journal means nothing was moved; a
  damaged one is an error (`ErrJournal`). State is the journal plus what is on disk; every step is idempotent.
- Journal destinations stay below the root they were read from; roots come from the active configuration.
- Links, junctions and mounts are never entered or replaced; parents are checked again right before each rename.
- Free space is summed over all roots of a volume, in the preview and in `Prepare`.
- `Options.Private` (`desktopbackup.PrivateFiles`) refuses ordinary files that would write AuraGo's own data;
  files only in a replaced project are counted as `moved_aside`. Windows short names are refused as `collision`.
- Projects swap as whole folders, everything else file by file; equal files are not touched.
- Protected data folders get the restore guard for 30 days and `transactions/` moved aside; rollback undoes both.

## Work Guidance

Add a new kind of move only with both directions and a crash test over all steps.

## Verification

`go test ./internal/desktoprestore`, plus `go vet` with `GOOS=linux` and `GOOS=darwin`.

## Child DOX Index

None.
