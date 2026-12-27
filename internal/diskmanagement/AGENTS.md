# Desktop disk management

## Purpose

Discover local physical volumes, manage host-owned mount assignments and confine Desktop file operations to explicitly published volumes.

## Ownership

This package owns the typed host protocol, mount ledger, platform adapters and pinned-root file access. `cmd/aurago-disk-service` is the optional privileged launcher. The server owns Desktop authorization, leases and manual Vault pairing. `internal/setup/disk*` owns local installation, automatic pairing and maintenance.

## Local Contracts

- Use local authenticated IPC, a host-owned configuration and atomic state publication. The HTTP transport dials the fixed local socket or named pipe and refuses redirects. The platform adapter independently revalidates the source, target and native ownership before mount mutations.
- First installation requires an interactive yes or explicit `--disk-management` on native systemd Linux or Windows. Keep ordinary server startup passive. Never infer consent from `--yes`, a missing terminal or a saved Desktop setting. Store declines separately. Verify the service binary against the platform pin in the client before installation.
- The AuraGo account keeps the token in the Vault. The verified Linux service builds host policy from the digest, extra exclusions and installer-owned UID, mount root and mandatory exclusions. On Windows protect service files and the NTFS mount root with administrator-owned ACLs. Require a paired snapshot before enabling only the disk toggle. Setup grants no volumes or writes.
- Maintain only services marked for this config path. Preserve manual installs, policy, keys, ledger and disabled settings. Restore the previous binary if a replacement fails its authenticated probe.
- The pairing check may connect to the verified local peer and close without sending a credential or requesting inventory. An invalid key or an HTTP 403 from the verified peer is reported as `disk_pairing_rejected`.
- A pending uncertain mount cannot acquire ownership from a matching path alone. External mounts can be published by exact path and stable volume identity. Native unmount requires a matching service receipt.
- Mounted file access uses the ordinary AuraGo OS account. Verify a pinned root against the observed volume before file operations and check mounted identity at every descendant. Treat symbolic links, reparse points, nested mounts and special files as outside the provider.
- File creates use native no-replace publication. Replacements and deletion require observed versions. Cross-location moves share the Desktop storage transfer contract.

## Work Guidance

Keep mounts outside agent workspaces. Source and target selection use discovered volume IDs and host-owned path policy. Broker errors use fixed codes and omit secrets.

## Verification

Run `go test ./internal/diskmanagement`, including `TestDiskServicePairingFailures`, and `go test ./internal/setup ./cmd/aurago-disk-service ./internal/audit -run TestDiskSetup` on Linux and Windows. Cross-build the native service for both platforms and use disposable secondary media for native mount acceptance. See `../../documentation/desktop-disk-management.md`.

## Child DOX Index
