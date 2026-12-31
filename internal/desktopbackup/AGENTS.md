# Desktop part of the backup

## Purpose

Contract of the desktop part of an `.ago` backup: live folders, archive names and the index.

## Ownership

`types.go` (roots, entries, report, reason codes), `roots.go`, `names.go`, `paths.go` (archive layout, `KindOf`,
`Destination`), `private.go` (AuraGo's own files, shared with the restore), `index.go` and `collect*.go` (the create side: `Plan`, `Write`). Server owns HTTP and the archive;
cydcreator and gamemaker own their inventories.

## Local Contracts

- Must not import server, desktop, cydcreator or gamemaker.
- `RootsFromConfig` follows `desktop.ConfigFromAuraConfig` and the Game Maker service; change them together.
- Every destination is computed by `Destination` from the active roots, never read from a stored path.
  No entry reaches `.aurago-restore`.
- Entry paths are full archive paths (`desktop/...`), `MTime` is in Unix seconds. Only indexed entries count.
- `ReadIndex` streams: what its callback collected is valid only when it returns nil. `IndexWriter` refuses
  whatever the reader refuses.
- Slug and build id patterns mirror cydcreator and gamemaker.
- `Plan` walks and stats; only `Options.Bundled` reads contents. `Write` enforces the budget with the real sizes.
- `Write` puts an entry into the archive only after its copy was verified and indexed: no partial entries, no name
  twice. Only archive, staging-folder and context errors abort it.
- Projects and artifact folders are all or nothing, except for secrets, links and unstorable names inside them.
  A project is copied under its lock and zipped after the unlock. The staging folder holds one folder at a time.
- Walks read through `os.Root` and never enter links, junctions, mounts or other devices; Windows cloud and
  deduplicated reparse points are content. Each live file is archived once, also with identical or nested roots.
- No backup carries `aurago-data.lock`. A project without revisions and without a folder is nothing to back up.
- The excluded names mirror the writers that create them (desktop publications, app install and delete, CYD and
  Game Maker publications, restore). A new temporary or backup name has to be added in `collect_walk.go`.

## Work Guidance

## Verification

`go test ./internal/desktopbackup`

## Child DOX Index

None.
