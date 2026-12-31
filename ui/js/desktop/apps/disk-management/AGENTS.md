# Disk Management

## Purpose

Inspect server drives and manage mount points.

## Ownership

- Files in `ui/js/desktop/apps/`: `disk-management.js`. Styles in `ui/css/`: `desktop-app-disk-management.css`.
- Related guides: `internal/diskmanagement/AGENTS.md`.

## Local Contracts

- `disk-management.js` renders host disk inventory, assignments and File Manager launches. Show setup reasons below the toolbar and link actionable states directly to their config target. The `disk_disabled` link focuses the enable toggle. Unavailable or pairing states focus a labeled setup region. Keep both targets visibly highlighted and keyboard reachable. Use server-issued volume and assignment IDs, scope pending fetches to the window and signal changes through `aurago:disk-mounts`. Verify `TestDesktopDiskManagementBrowser` in Standard and Fruity plus `TestDesktopDiskManagementSetupNavigationBrowser` at desktop and mobile widths, including keyboard activation and navigation without config writes.
- Filter disks and volumes locally, including paths and assignment names. On compact windows switch between the drive list and the selected volume. Estimate used space only from a valid reported free value. Mounted File Manager access reflects the effective `writable` flag. Preserve failed edits, confirm discards, unmounts and assignment removal, and block changes on a stale inventory until refresh succeeds.

## Work Guidance

## Verification

## Child DOX Index

None.
