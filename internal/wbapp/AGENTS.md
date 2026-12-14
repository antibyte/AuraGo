# WasBas application services

## Purpose

Provide portable project operations shared by the trusted AuraGo host and standalone server.

## Ownership

- `storage.go` and platform link checks own project confinement, quotas and atomic publication. `database.go` owns SQLite snapshots and the named SELECT grammar.
- `actions.go`, `worker.go` and `../wasbas/ir/image.go` own server modules, the one-shot subprocess and its versioned image. `package.go` owns archive verification and transport.

## Local Contracts

- Accept only logical file names in data or read-only assets. Never expose the database, metadata or source tree through a file command. Check identity, links, cancellation and quota before publication.
- Bind SQL values. Reject undeclared query names, unrecognized grammar and unfiltered destructive operations. Serialize each project mutation.
- No worker environment credentials, unrestricted operating system calls or unbounded messages. The parent intersects operator policy with the declared action grants on every job, including secondary grants.
- Keep the public page separate from private definitions. Verify the approved digest before interpreting an archive. Share the page and asset limits with native exports through `NativeImports`, keeping the offline and backend envelope flags mutually exclusive.

## Work Guidance

Review new commands against both parents. Preserve the existing browser storage API and do not package runtime content.

## Verification

Run `go test ./internal/wbapp ./internal/wbserver` and `TestWasBasHostBrowser` with Chrome. Verify Windows and Unix link behavior.

## Child DOX Index

- `native/AGENTS.md` — Offline system WebView hosts, packaging, APK signing and host rebuilds.
