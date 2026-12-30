# Update artifact retention

Linux source and binary updates automatically retain the current version and
two distinct previous versions. A rollback version consists of its executable,
verified resource set and completed update backup. Shared resource sets are
stored once. Explicitly archived executables and release outputs can retain
additional resource sets; the maintenance preview explains these exceptions.
The collector keeps Disk Service executables separately. It checks both the
release filename and the Go command path before excluding them from web pin
discovery. This does not install, enable or restart a host service.

## Manual QA deployments

The two most recent distinct QA base commits are retained across **all** dated
QA directories, independently of the two regular rollback versions. A snapshot
is a private `.aurago-update/qa-YYYYMMDD/rollback-<label>/` directory containing
`aurago_linux`, `base` and `candidate` (full Git commit IDs), `pre-update.bundle`,
optional `source-bundles/*.bundle` and `pin` (the archived binary's web set ID).
Write the pin last under the update lock. Its modification time orders snapshots
even when additional source bundles arrive later.

After confirming the new QA deployment, run the following from the installation
root. The first command previews the changes. The second applies them.

```sh
./bin/aurago_linux --update-maintenance --root "$PWD" --qa-only
./bin/aurago_linux --update-maintenance --root "$PWD" --qa-only --apply --summary
```

Regular update maintenance includes the same QA limit. For manual deployments
outside the updater, the second command can also run from a service-user timer.
QA-only runs leave regular transactions, staging areas, caches and the update
status ledger alone. They can remove only superseded QA snapshots and their
exclusive web sets. Shared pins, release outputs and archived QA executables
remain protected. The collector reads binary metadata without running backups.
It requires the recorded commits and bundle heads to be reachable from the
checkout's HEAD before discarding history. If a snapshot is incomplete or a
pin cannot be verified, inspect the preview and finish or repair the snapshot.

## Lifecycle and storage

The private `.aurago-update/transactions/txn-*` directories contain backups and
atomic version-1 JSON manifests. Manifests record the canonical installation,
transaction ID/time, binary checksums, resource IDs, backup completion and the
outcome (`pending`, `confirmed`, `rolled_back`, `uncertain`). They contain no
credentials. The actual backup can contain credentials and remains private.

Before the updated binary starts, its passive maintenance mode enumerates
`config.SQLiteDatabasePaths` from the installation's configuration. The updater
backs up these files, including custom paths and WAL/SHM sidecars, into indexed
private copies and uses the same NUL-delimited path manifest for rollback.
Planner, Launchpad, Optimization, Virtual Computers and Game Maker participate.
An unreadable configuration, failed copy or failed space check prevents startup
and database migrations. Large payload directories are not copied wholesale.
The existing rebuildable-index and linked-device credential exclusions remain.

Release checksum files supplied through the environment are not verification
receipts. The updater fetches and verifies its own manifest, reuses only that
verified file and leaves caller-owned files untouched during cleanup.

The updater holds a kernel lock across backup, installation, readiness and
collection. Resource installation also shares its existing asset lock with
collection. A new version becomes confirmed only after asset verification,
core readiness and the existing conditional tsnet readiness check. Cleanup
failures do not roll back a healthy update.

After a restart, systemd can report an active process while AuraGo is still
verifying web files and opening databases. The updater waits up to 180 seconds
for the local API to report readiness with the expected asset set. It continues
as soon as this succeeds. The same startup allowance applies when restoring a
previously ready installation. If the new core fails this check, the updater
rolls back. A previously ready tsnet node has a separate 210-second check
after the new core is ready.

On a slow machine or VM, run `./update.sh --startup-timeout=600` to allow ten
minutes per API start, including recovery. The option takes 1 to 3600 whole
seconds. The updater validates it before stopping the service. Packaging and
Go compilation have no updater deadline and use none of this startup time.
AuraGo stays offline during the source build. The updater reports build time
and the wait for the API separately.

The cleanup readiness subprocess probes the running server and checks its pinned,
verified resource-set headers. It does not repeat the local file hashing already
performed by cleanup: slow storage must not exhaust the 20-second subprocess
deadline before the readiness request starts. A failed check still blocks deletion.

The maintenance CLI identifies resource pins from Go build metadata when
available. Binaries built with `-trimpath` omit linker flags from that metadata;
for those, the CLI matches linked IDs against installed resource sets without
executing archived binaries. Unreadable or ambiguous pins stop cleanup.
Explicitly retained binaries without an installed resource-set match stay
protected without blocking cleanup of verified update backups.

Unexpected termination, failed recovery or `--no-restart` leaves an unresolved
transaction. Further updates and collection stop until an administrator has
verified recovery. Temporary download/packaging directories are removed by the
exit handler; leftovers from a hard kill are collected after recovery. Old
rollback generations never get deleted just to make room for an update.
Directories selected for removal are first atomically renamed with an
installation-specific `.aurago-retired-...` suffix. If removal fails halfway,
the next cleanup can retry without relying on a partially deleted manifest.

Source updates package their resource archive into temporary staging, not
`deploy/`. Binary update backups exclude `assets/web`; they refer to the shared
resource sets instead of duplicating the complete version history.

Git checkouts with Go build the checked-out source and matching resources without
requesting GitHub Release metadata or `SHA256SUMS`. Installations consuming release
binaries resolve one release tag and verify its checksum manifest before stopping
the service, then use that same tag throughout the update. A checkout without Go
uses release binaries, which may predate newer Git changes; install Go to build
those changes. Downloads retry transient errors such as HTTP 503 at most three
times, with bounded connection/retry waits. HTTP 404 and checksum mismatches remain
failures. Optional signatures stay quiet; strict signature verification remains
mandatory when enabled. Required artifact failures after shutdown roll back.

An older updater that exits directly after shutdown can leave an `uncertain`
transaction and a stopped service. A new updater does not bypass that state:
inspect the installed binary, resources, service and saved transaction, then use
the verified recovery procedure below. Do not delete transaction backups to
force another update. Curl retry semantics are documented in the
[curl manual](https://curl.se/docs/manpage.html#--retry).

Before a source build, `update.sh` reads the target `go.mod`, `go.sum` and
local module manifests under `third_party/` into its temporary work directory.
For a divergent checkout these files come from the previewed merge. A rebuild
without incoming changes uses the current commit. With `GOWORK=off`, Go selects
the target toolchain and downloads the required modules before service shutdown.
If either step fails, the running service stays up. Check DNS, `GOPROXY` and
`GOTOOLCHAIN` for the account running the update, then retry.

The build cache is `.aurago-update/go-cache`. After the build or update, the
updater clears it if it exceeds 4 GiB. This threshold applies after compilation.
Go retains downloaded toolchains and modules in its normal module cache.
Cleanup leaves user-wide Go and Docker caches intact. A free-space preflight
budgets the selected backup data plus build and staging space before shutdown.

## Administrative preview and cleanup

Run from the installation directory, using the installed binary:

```sh
./bin/aurago_linux --update-maintenance --root "$PWD" --adopt-legacy
./bin/aurago_linux --update-maintenance --root "$PWD" --adopt-legacy --apply
```

`--update-maintenance` must be the **first** argument of the binary; the command
rejects it in any later position. `--root` is required, and no positional
arguments are accepted.

| Flag | Purpose |
|---|---|
| `--root <dir>` | Installation directory (required) |
| `--apply` | Apply the cleanup; without it the command only previews |
| `--qa-only` | Limit collection to old manual QA rollbacks and their exclusive web sets |
| `--adopt-legacy` | Include provably installation-owned legacy update artifacts |
| `--summary` | Print a compact cleanup summary instead of the JSON inventory |
| `--database-paths` | Print the NUL-delimited configured SQLite paths without opening the databases |
| `--check-pending` | Validate the transaction state before an update |
| `--resolve <txn>` | Resolve this transaction after a verified recovery; requires `--apply` and `--outcome` |
| `--outcome <confirmed\|rolled_back>` | Outcome recorded for `--resolve` |

`--check-pending` reports an unresolved update — a `pending` or `uncertain`
transaction, or a transaction without a completed backup — and exits with a
nonzero status. `--resolve` requires `--apply` and one of the two outcomes
`confirmed` or `rolled_back`.

Without `--apply`, the command only inventories and verifies files (apart from
creating lock files). JSON output lists paths, sizes, protection/deletion reasons,
completed deletions and errors. On Linux, freed-byte accounting uses allocated
file blocks, excludes multiply linked files and is conservative; filesystem
metadata and concurrent disk activity can make `df` differ. A nonzero exit code
means cleanup did not finish. Apply requires a ready running version matching
the installed resource pin. The command runs before service/vault initialization
and is an administrator CLI, not an agent tool or HTTP write endpoint.

`update.sh` requests `--summary` to show one line with removed/kept artifact
counts and freed space instead of the full JSON inventory. Pending removals and
warnings remain visible, and failures retain their error message and nonzero
exit code. Omit `--summary` for the detailed diagnostic inventory above. An
older rollback binary without this option gets a generic cleanup success line.

`--adopt-legacy` includes old update archives and `/tmp/aurago-backup-*` only when
their provenance can be established. Legacy backups require matching ownership,
an installation-bound saved tsnet path, an identifiable binary and verified
resources. The two retained legacy backups are copied into private staging,
verified and atomically published before their old copies are removed. Unknown
backups are preserved; a timestamp alone is never evidence of ownership or
historical service health.

Unregistered resource sets have a 24-hour adoption grace period to protect
fresh manual builds. Explicit release archives carry a persistent
`aurago-web-assets-<id>.release.json` marker; existing release metadata and
retained release binaries also protect their pins. Unknown, damaged, linked or
unreadable objects are kept and reported. Routine cleanup does not target
`backups/`, models, audio, homepage projects, other runtime data or Docker volumes.

After resolving an interrupted update and starting the intended version:

```sh
./bin/aurago_linux --update-maintenance --root "$PWD" \
  --resolve txn-EXAMPLE --outcome confirmed --apply
# Or, after restoring the original binary/data and restarting:
./bin/aurago_linux --update-maintenance --root "$PWD" \
  --resolve txn-EXAMPLE --outcome rolled_back --apply
```

Resolution verifies the selected binary checksum, its resources and readiness;
saved tsnet state also requires tsnet readiness. It does not itself restore user
data. Preview and apply collection afterwards. Incomplete backups can only be
resolved as a verified rollback, never promoted to a confirmed new version.

Cleanup results are persisted as `data/update_cleanup_status.json` without raw
errors or credentials. This sanitized file is readable by the service account
even after an administrator runs the updater as root. The server
imports recurring failures into the existing operational-issue lifecycle;
polling one result does not increment the occurrence count. A subsequent
successful collection resolves the issue. Normal daily notice rules apply.

## Verification and rollout

Regression fixtures cover twelve successive updates, shared resource sets,
rollback/release pins, legacy adoption, readiness failures, pending/corrupt
state, resource integrity, symlinks, changed file identities, lock inheritance,
cache thresholds, shell exit cleanup and binary resource restoration. Linux
tests also run with the race detector. These fixtures do not constitute a live
installation or deletion test on the deployment host.

Install the updated code through the normal deployment process before using
the maintenance CLI on an existing server. The first healthy update performs
legacy adoption and collection; a manual preview provides an inventory first.
Deleting unknown manual backups remains a separate administrative decision.
