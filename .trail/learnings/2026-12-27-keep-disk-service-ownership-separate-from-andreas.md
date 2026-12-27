---
title: Keep disk service ownership separate from the Desktop switch and update rollback
author: Andreas
date: 2026-12-27
branch: main
id: l-174cb7c8
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - cmd/aurago-disk-service/main.go
  - cmd/aurago/main.go
  - documentation/desktop-disk-management.md
  - install.sh
  - internal/audit/audit_manifests.go
  - internal/audit/bluetooth_kit_test.go
  - internal/audit/chromium_sandbox_profile_test.go
  - internal/audit/tsnet_update_contract_test.go
  - internal/config/config.go
---

## Decided
Keep consent to maintain a privileged host service separate from the Desktop switch. Run the initial host installation after the core update is confirmed, even if a running service then needs a second start. The updater can restore the old application and databases, but its rollback does not cover a new host service.

## Tried and ruled out
Using the Desktop switch as the maintenance marker would make a disabled UI indistinguishable from an unmanaged installation. Letting the service account generate the entire privileged policy would also let it select its own mount root and published paths.

## Watch out
Only a marked service for the same configuration may be maintained unattended. The verified broker accepts a pairing digest and extra exclusions from the user process. Keep a fresh readiness timeout for any additional core start.

In the code: update.sh apply_disk_setup, internal/setup/disk_service_linux.sh, cmd/aurago-disk-service/main.go, TestDiskSetupUpdater and TestDiskSetupPolicy.
