# File replacement and free space

## Purpose

Publish prepared files with bounded, context-aware platform replacement retries, measure free disk space for download preflights, report the real location of an existing path (`FinalPath`), and recognise the names that a file system takes for `.git` (`InGitFolder`).

## Ownership

`Rename`, `RenameContext` and `RenameRootContext` own replacement retries. `FreeDiskBytes` owns the platform free-space probe. `FinalPath` owns the real-location probe. `SyncTree` makes a written tree durable. Callers own path authorization,
temporary file creation, permissions, syncing, serialization, cleanup, publication
acknowledgements and free-space thresholds. This package does not grant filesystem access.

## Local Contracts

- Use `os.Rename` without removing the destination first. Preserve its errors.
- `WithPublicationGate` lets an owner serialize each final local rename against
  revocation. The callback is bounded, invokes the commit at most once, and must
  not enter another gated operation. It grants no path permission. Network work,
  preparation and Windows retry delays stay outside the gate. `WriteFileContext`
  prepares and syncs a temporary file, then uses this same replacement boundary.
- Retry only Windows permission/sharing violations, at most eight attempts with
  15–105 ms delays. Context cancellation stops waiting and prevents later attempts.
- `FinalPath(p)` returns the real location of an existing path with every symlink and, on Windows, every junction resolved. `filepath.EvalSymlinks` stops at junctions on Windows, and some Windows volumes cannot name a final path and return an error, so callers decide what a failure means. It grants no path permission. The server's root-bound file system (`internal/server/fileserver.go`) and the desktop integrity check (`internal/desktop/service_integrity.go`) use it.
- `InGitFolder(path)` looks at names only and knows what Git refuses under `core.protectNTFS` and `core.protectHFS`. A caller that must keep somebody out of `.git` also asks it about the final path, because a link or a short name can lead there.
- Vault, Config, native editors, and both MissionV2 state files share this primitive.
- The Homepage writers share it too: proxy routes, webserver state, asset copies, `next.config` files, local project files, local templates and artifact manifests are published through `WriteFileContext`, so a failed write never leaves a half-written file behind. A file that a running container has bind-mounted is the exception the caller must handle, because a rename would leave the container on the old inode; the Homepage Caddyfile is therefore written in place by its caller.
- Token storage and Desktop archive publication share the same retry behavior; rooted callers supply an authorized root rename callback, never an unchecked absolute-path fallback.
  Keep their existing filesystem gates, locks, file modes, and error handling.
- `FreeDiskBytes(path)` reports the bytes available to the current user (`statfs`
  `Bavail*Bsize` on Linux, macOS and FreeBSD, the caller quota of `GetDiskFreeSpaceEx`
  on Windows, `errors.ErrUnsupported` on every other GOOS so the package still builds there)
  on the filesystem of the nearest existing directory at or above `path`; it never
  creates directories. It walks up only past missing paths, paths below a non-directory
  and non-directory entries; any other `os.Stat` error is returned. Local LLM's swappable `availableDiskBytes` and Local
  Wikipedia's `localwiki.Deps.FreeDiskBytes` default to it; tests replace those hooks.
- `SyncTree(root)` calls `syncfs` on Linux and syncs every regular file (and folder, except on Windows) elsewhere.
  It follows no links; on Windows the files must be writable.
- `IsWindowsDeviceName` is the single rule for Windows device names (desktop paths and backup names).

## Work Guidance

- Keep replacement independent of secret handling, configuration, and tool policy.

## Verification

- `go test ./internal/fileutil ./internal/config ./internal/security`
- `FinalPath` callers: `go test ./internal/server -run 'RootBound|DesktopSignedApp'`
- On Windows, `TestVaultAtomicReplaceHandlesWindowsReaders` verifies transient
  readers, successful retries, cancellation, and temporary file cleanup.
- `go test ./internal/tools -run 'Hashline|FileEditor|WriteFileAtomic|NotesNativeFileGuards|MQTTMissionTriggers|MissionQueue'`
- Names of `.git`: `go test ./internal/fileutil -run InGitFolder`
- Free space: `go test ./internal/fileutil -run 'FreeDiskBytes|NearestExistingDir'` and
  `GOOS=darwin GOARCH=arm64 go build ./internal/fileutil`, `GOOS=linux GOARCH=arm go build ./internal/fileutil`
  and the unsupported-probe targets `GOOS=openbsd`, `GOOS=js GOARCH=wasm`, `GOOS=wasip1 GOARCH=wasm`.

## Child DOX Index

None.
