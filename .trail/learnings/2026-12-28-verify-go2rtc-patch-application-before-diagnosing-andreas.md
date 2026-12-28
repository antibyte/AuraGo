---
title: Verify go2rtc patch application before diagnosing a camera connection failure
author: Andreas
date: 2026-12-28
branch: audit/browser-20261227
id: l-b4070e95
scope: repo
status: active
src: agent
touches:
  - internal/server/AGENTS.md
  - internal/server/go2rtc_app_handlers.go
  - internal/tools/AGENTS.md
  - internal/tools/go2rtc.go
  - internal/tools/go2rtc_media.go
  - internal/tools/go2rtc_media_test.go
  - internal/tools/go2rtc_sidecar/tuya.patch
  - scripts/test-widget-network-cameras.mjs
  - ui/AGENTS.md
  - ui/js/desktop/bundles/main.bundle.js
---

## Decided
Validate the complete managed go2rtc build against the source archive pinned by the Dockerfile. Limit Tuya and lifecycle patches to necessary changes. Keep the existing source and compiler checksums, patch order and WebRTC lifecycle attestation.

## Tried and ruled out
The compiler image and patch executable were present. The operator saw a refused connection and a combined RUN step ending with code 1. Its repeated failure was caused by three patch hunks that rewrote arrows in upstream comments through two broken character decodings. The context archive test passed because it checks the transferred files, not patch application. Removing those comment changes let the original tests and build complete without a different toolchain.

## Watch out
Do not tag a corrected build with an older image ID. The exact patch bytes are part of the managed image name. A passing context dry run alone does not run the upstream tests.

In the code: internal/tools/go2rtc_sidecar/tuya.patch, internal/tools/go2rtc_sidecar/Dockerfile and go2RTCManagedImage. Check both patches with patch -p1 --dry-run against the verified archive and run the real build stage with its TestAuraGo cases.
