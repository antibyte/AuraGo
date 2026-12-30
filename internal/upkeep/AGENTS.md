# Update artifact upkeep

## Purpose

`internal/upkeep` owns installation-scoped preview, guarded deletion, transaction
recovery and the `--update-maintenance` CLI used by `update.sh`.

## Ownership

Keep the current executable and resource set plus two verified rollback versions.
The updater owns transaction manifests; this package verifies them before collection.
Manual QA deployments have their own installation-wide limit of two distinct
rollback revisions across all `.aurago-update/qa-YYYYMMDD/rollback-*` directories.

## Local Contracts

- Before starting a candidate, `update.sh` invokes its passive
  `--update-maintenance --root <install> --database-paths` mode. It emits only
  NUL-delimited `config.SQLiteDatabasePaths` entries, without opening stores.
  Private indexed copies include WAL/SHM for every configured filename and are
  restored from the same path manifest after failed startup. A failed copy or
  space check prevents startup/migrations. Payload directories remain excluded.
- Checksum manifest reuse requires this process's successful verification receipt;
  inherited file paths grant no trust and are never removed by update cleanup.
- Run optional Disk Management setup after update confirmation or from either
  already-current path. Keep `--yes` maintenance-only without explicit opt-in
  and defer host changes under `--no-restart`. Only a new installation needs
  a running core service restarted with a fresh readiness budget. For a missing
  service pin, recommend `./update.sh --rebuild --disk-management`. Verify
  `TestDiskSetupUpdater` and `TestUpdaterColdStartReadiness`.

- `internal/updater` passes Bash, script and log paths as literal POSIX shell
  arguments. Preserve detached `nohup`, `--yes`, null stdin, appended stdout/stderr
  logging and the configured working directory. Verify special-character paths
  with harmless fixture scripts, never a real update.
- Do not execute archived binaries to identify their web-asset pins. Read Go build
  metadata when available. For `-trimpath` binaries, match linked 64-character
  IDs only against installed resource-set directory names; reject ambiguous
  matches before any deletion. Keep explicitly retained binaries with no
  installed resource-set match without blocking cleanup of verified update
  backups; still reject unreadable binaries.
- Preview is the default. Applying cleanup requires locks, verified resources,
  resolved transactions and running-version readiness. Keep unknown, damaged or
  unreadable artifacts rather than guessing their provenance.
- Keep canonical Disk Service binaries with the matching Go command path.
  They carry no web pin. Continue to reject unidentified executables.
- Publish QA snapshots under the update lock with `base`, `candidate`, `pin`,
  `aurago_linux`, `pre-update.bundle` and optional `source-bundles/*.bundle`.
  After successful QA activation run `--update-maintenance --root "$PWD" --qa-only --apply --summary`.
  Keep the two newest distinct base revisions by pin mtime. Require reachable
  Git history and valid pins before retirement. Protect shared resources,
  archived QA binaries and the regular update ledger. See `documentation/update-retention.md`.
- The readiness subprocess checks the running server's pinned, verified resource
  set without rehashing local assets. Keep full local verification in cleanup and
  explicit `--check-assets`; disk reads must not consume the readiness deadline.
- Use `wait_for_core_ready` for the first core probe after starting a candidate
  or restarting a previously ready installation. Validate `--startup-timeout=SECONDS`
  (1–3600, default 180) before shutdown. Start a fresh wait per launch for
  service-side asset verification and database startup. Keep source build time,
  preflight probes and tsnet checks independent. Verify `TestUpdaterColdStartReadiness`.
- Keep cleanup results sanitized in `data/update_cleanup_status.json`; private
  backups may contain credentials.
- The updater's retention helper emits a compact summary with removed/kept counts
  and freed space. Keep the maintenance CLI's default JSON inventory for
  diagnostics; `--summary` must preserve failure exit codes and visible errors.
  Older rollback binaries without `--summary` get a generic success line.
- After a confirmed successful restart, `update.sh` starts retention in the
  background only after its own staging and ownership finalization. The worker
  inherits update-lock descriptor 9, ignores hangup and detaches all terminal
  streams. Its compact result/errors go to `.aurago-update/cleanup.log`; the
  existing sanitized status remains in `data/update_cleanup_status.json`.
  Restore the migrated service account's state ownership after legacy adoption;
  background sudo must never prompt.
  Failed, interrupted and deferred-restart updates do not schedule this worker;
  rollback cleanup remains synchronous.
- Source builds with Go do not resolve the AuraGo application release. Optional
  Phonon provisioning uses the source-pinned resource package independently.
  Reject missing/invalid current-binary resource pins before shutdown and explain that
  recovery requires rebuilding with generated asset flags and `--check-assets`;
  packaging alone cannot repair an unpinned executable. Never guess an asset set.
  Release installs pin the tag and checksum manifest before shutdown and reuse
  that pair throughout the update. Retry transient downloads at most three
  times; retain mandatory checksums and fail-closed official release signatures.
  Required artifact failures after shutdown use `abort_update`, preserving
  rollback and unresolved-transaction safeguards.
- Official releases require signatures without user setup. `internal/releaseverify`
  owns the embedded root and offline keyed verifier. The generated bootstrap
  provisions a size/SHA-256-pinned helper into the private installation's
  `.aurago-update/tools` cache; validate every cache hit before execution. Keyless
  and custom-key fallback provisions pinned Cosign with existing issuer/identity
  checks. Invalid, incomplete or oversized metadata fails closed; an explicit
  operator key never falls back to the embedded root or a release certificate.
  Legacy unsigned fork releases retain their existing optional/strict policy.
  Builders still sign and verify the finished manifest before publication;
  `AURAGO_ALLOW_UNSIGNED_RELEASES=1` only controls explicit legacy publication.
  See `internal/releaseverify/AGENTS.md` and `documentation/release-signatures.md`.
- Reject unknown options before re-execution. Close lock descriptor 9 for Git
  fetch and merge so detached Git maintenance cannot retain the updater lock.
  Keep the lock in the parent and the designated retention worker.
- A local `.git` directory or worktree file selects source mode. Any staged or
  unstaged tracked change blocks a source update before shutdown. Preview a
  diverged merge between the fetched and local commits before stopping AuraGo.
  Use `git merge-tree --write-tree` or an isolated scratch clone on older Git.
  Report conflicts and stop the update while the service is still running.
  Keep the existing fast-forward and explicit `--force-reset` paths. Check
  incoming untracked-file collisions before shutdown and back up byte-identical
  files only during integration. Recheck both Git revisions and the tracked
  checkout before shutdown and integration. Keep non-destructive rollback for
  late failures. An incomplete rollback remains unresolved and must leave the
  service stopped.
- Updates retain the current master-key storage, including legacy `.env` files.
  A key migration is a separate operator action.
- Updater self-refresh downloads into a private same-filesystem temporary file,
  verifies the signed manifest's asset checksum and sets executable permissions
  before atomic replacement. Failure or interruption preserves the installed
  script; never download directly over it. Verify `TestUpdaterSelfRefresh*`.
- The systemd stop command has a 75-second client deadline, leaving a reporting
  margin above the service's 60-second stop deadline. Preserve foreground sudo
  authentication and distinguish command failures from timeouts. A forced stop
  still aborts before file changes and restores the unchanged installation.
- `repair-update.sh` migrates blocked old script copies under the existing update
  lock. Verify the manifest and updater before atomic replacement; preserve config,
  master keys, binaries and running services. Save the old script privately. An
  optional `--run` releases the repair lock before invoking the repaired updater.
  Old binaries cannot discover this migration retroactively; operators deploy it
  through existing management access, without end-user crypto setup.
- Windows entrypoints default to `scripts/start-release-ci.ps1`: publish committed
  `main`, dispatch `release.yml` with the expected SHA and wait for its exit status.
  Local drafts remain outside the build. CI checks out the exact source commit,
  requires its complete Security Gates run and any Training Dataset Gates run
  triggered by that push, builds all native assets and signs with GitHub OIDC.
  Keep local profiles and the embedded trust root unchanged.
  CI retains all releases/tags and explicitly dispatches Docker publication after
  the native draft is fully uploaded, verified and published.
- Optional local Windows maintainer setup pins Cosign and atomically creates the
  user-only
  `%LOCALAPPDATA%\AuraGo\release-signing` profile with an encrypted private key
  and DPAPI-protected password. Preserve existing keys. `scripts/make_release.ps1 -Local`
  or explicit key configuration retains local builds. Both actual Windows builders
  preflight signing before cleanup/build; explicit environment configuration and
  CI retain precedence. Restore the caller's environment after profile signing.
  End-user trust comes from the reviewed embedded public root; never trust a
  release's self-declared key. Root-signed keyrings authorize successor release keys.
- Publish Windows release drafts only after every asset upload succeeds. A failed
  upload or publication must stop before retention deletes anything. Retain three
  stable AuraGo releases without counting drafts or integration prereleases.
  `AURAGO_KEEP_RELEASES=1` skips retention and preserves every existing release/tag.

## Work Guidance

Keep `update.sh`, the maintenance CLI and the release build flags aligned.
Already-current updates may repair the service user's Chromium AppArmor profile;
they report that AuraGo was not rebuilt or restarted, rather than claiming no files changed.
Both Windows builders must reject dirty source trees and link the reviewed commit
and generated UI pins into main binaries; report changed paths when refusing
publication. Pass linker flags as one native argument.
The managed gog build verifies all six packages against committed pins before
compiling AuraGo. Preserve LF source checkouts; reject converted caches. After a
reviewed helper source/compiler change, rebuild with `-write-manifest`, verify
Windows/Linux reproducibility and commit the manifest before releasing.
The local dispatcher pushes reviewed HEAD even when already committed. CI never
pushes an older checkout back to main. The PowerShell publisher pins the release
target and passes a flat asset list plus a BOM-free notes file.

## Verification

Run `go test ./internal/updater ./internal/upkeep ./internal/releaseverify` and
`go test ./internal/audit -run 'Update|ReleaseSignature|ReleaseBootstrap|ReleaseVerifier'`
after relevant changes. Run `bash -n` on each of `update.sh`, `install.sh`, and
`repair-update.sh`.
Use `TestQARetention*` and `TestCleanupClassifiesOnlyCanonicalDiskServiceBinary`
for QA retention and sidecar classification changes.
`TestUpdaterGitPreflightBeforeShutdown` covers real Git conflicts and a mocked
shutdown boundary, including the fallback used by older Git.
Run the updater's shell quotation and launch tests on Linux with Bash; Windows
does not exercise those platform-specific tests. The same applies to
`TestUpdateConfigFallbackOnlyTrustedTransactionBackups`: Git Bash's `noacl` mounts
ignore `chmod` and `ln -s`, so it skips on Windows and only Linux proves the guard.

## Child DOX Index

None.
