# Game Maker export, revisions and receipts

## Purpose

Revision blobs, publication fingerprints, filesystem receipts and ZIP export.

## Ownership

This block belongs to the Game Maker contract. The Studio contract, the shared
game lifecycle and the sprite/model library stay in `internal/gamemaker/AGENTS.md`.

## Local Contracts

- Revision blobs are SHA-256 addressed and deduplicated. Restore creates a new revision; export excludes tokens, staging, revision metadata, and AuraGo state while including source, output, local runtimes, assets, and third-party notices.
- Revision listings compare file hashes with each revision's parent, include
  added/changed/deleted project-relative paths in sorted order (at most 40),
  and expose the full changed count plus a truncation flag.
- Publication holds the source/build locks and rechecks the build fingerprint
  over public source, assets, runtimes and output (excluding private conversation state) before creating a revision.
  Generated asset writes share the source lock. Changed or missing fingerprints
  reject publication while preserving the working copy and playable revision.
  A failed revision commit must retain staged blob work for retry or explicit cleanup;
  rollback removes only records and blobs created by that failed attempt.
- Publication and deletion write a private filesystem receipt before moving
  project directories. On restart, recover only when the project revision and
  expected files establish the outcome; retain ambiguous receipts for review.
  Incomplete temporary receipt writes may be removed without changing projects.
- The revision and successful job completion share one database transaction.
  A failed job-completion write rolls back publication. Retained-draft cleanup
  finishes before releasing the project writer, so it cannot remove a newer job.
- Keep legacy Phaser 4.2.1 and Three.js r185/r186/r187 available to existing revisions. Restore the matching core for every referenced Three.js module, including the unversioned r185 core. New starters use Phaser 4.3.0 and Three.js r188.
- ZIP export reads one published revision from the blob store, verifies sizes/hashes and index.html/game.json (plus dist/game.js when src/main.ts exists), and retains that revision's runtime files. Never export mutable workspace edits alongside old compiled output. Finish a temporary archive before committing HTTP download headers; export failures must not become successful partial ZIPs. Include standalone HTTP-server instructions; file:// is not a supported launch path. Check extracted 2D/3D games without the preview boot/driver, including subdirectory hosting, imported assets and audio. `TestNightlyExportBrowser` does that for one unmodified platformer export and one exploration export that uses the guided default catalog models, with no LLM, when `GAMEMAKER_NIGHTLY_BROWSER=1`. The larger `GAMEMAKER_*_BROWSER` suites stay opt-in.

## Work Guidance

Keep these rules binding for every Game Maker change in this area. A rule that
applies to the whole Studio belongs in the parent contract.

## Verification

The nightly fixture compares installed starter source against the current template generator, then verifies the real published ZIP in a browser; formatting changes must not weaken export acceptance.

`TestNightlyExportBrowser` (`GAMEMAKER_NIGHTLY_BROWSER=1`), the revision and
publication fingerprint tests, and `TestFilesystemReceiptPublicationAcceptsRelativeWorkspace`.

## Child DOX Index

None.
