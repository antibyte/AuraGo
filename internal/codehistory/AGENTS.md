# Local history of Code Studio

## Purpose

File versions and agent checkpoints of all Code Studio workspaces, and the one rule which files hold credentials and
never leave a workspace.

## Ownership

`Store` owns `<DataDir>/code_studio/history.db` and the folder `blobs/` beside it. Versions are in `versions.go`,
checkpoints in `checkpoints*.go`, contents in `blobs.go`, limits and cleaning up in `prune.go`, names and contents with
credentials in `sensitive.go`, `credentials.go` and `key_excerpt.go`. The package knows no HTTP, no container and no user.
When something is recorded, restored or refused, and what the answers say, belongs to `../server/AGENTS.md` ("Code Studio").
Other packages import only the rule about credentials.

## Local Contracts

- A version made with `NewVersion.Keep` and answered with `Version.Kept` is a promise: no save merges it, no limit removes it
  before its time, and it ages from the moment something replaced it. Only the clean-up of the user, `PurgeWorkspace` and a new
  name that sounds like a secret end it earlier. A workspace that holds too many promises gets an ordinary version and
  `Kept: false`. Verify `TestPromisedVersionsStay` and `TestReplacedVersionAgesFromItsReplacement`.
- Write transactions go through `tx`, which lets one in at a time: SQLite serves those that wait for its write lock in no
  order, and one can fail after `busy_timeout`.
- `Store.Recovery` searches version and sealed checkpoint metadata by workspace, path or label. Return the newest 200 matches
  and a truncation flag. Do not load blobs or include sensitive, binary or folder checkpoint entries. Verify `TestCheckpointFirstWriteWinsAndSeal`.
- `Version.Mode` holds the permissions of the file, 0 when nobody knows them.
- Contents up to 256 KiB (compressed) are in `history.db`, because one sync brings many of them to the disk; larger ones are
  files, each synced before its row. Rows survive a crash at once, a power failure after a sync: `Seal` syncs a turn, `Sync` the
  versions of a job, and a row is gone on the disk before its file goes. An unfinished turn stays `interrupted`. Verify
  `TestPowerFailureLeavesNothingHalf` (sees the syncs only on Linux) and `TestKilledProcessLeavesNothingHalf`.
- `Prune` keeps the limits of `DefaultLimits` and gives freed space back. Verify `TestDatabaseShrinks`.
- A damaged database moves together with `blobs/` into `history.db.corrupt-*`, and the history starts empty
  (`dbutil.WithOwnedRecovery`). Nothing deletes that folder: it can hold the only copy of somebody's work. Verify
  `TestDamagedDatabaseIsSetAsideWithItsContents`.
- A change of the tables raises `schemaVersion`, keeps every existing row and gets a step in
  `TestOpenAddsPromisesToAnOlderDatabase`.
- `Seal` counts `Added` and `Deleted` lines once, so that a list of checkpoints reads no contents. They are nil for a file that
  is binary, sensitive or over 1 MiB, and for the rest of a turn after one second. Verify `TestSealCountsLines*` and
  `TestCountingLinesHasALimit`.
- A new name or content with credentials belongs in `sensitive.go`, with a line in both tables of its test, and in
  `sensitive-model.js` of the page. `PrivateKeyPattern` runs as grep on foreign hosts: POSIX syntax only.

## Work Guidance

Every caller passes the workspace: a version or checkpoint of another one is `ErrNotFound`, never an error that says it exists.

## Verification

`go test ./internal/codehistory`, and on Linux `go test ./internal/server -run 'CodeStudio(History|Checkpoint|Undo|Delete|.*Promise)'`.

## Child DOX Index

None.
