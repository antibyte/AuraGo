---
title: Recheck permissions after a busy toolbar unlocks
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-f6043851
scope: repo
status: active
src: agent
touches:
  - scripts/test-desktop-start-search.mjs
  - ui/AGENTS.md
  - ui/cfg/network_shares.js
  - ui/config_network_shares_browser_test.go
  - ui/js/config/feedback.js
---

## Decided
Calculate permission-dependent actions again after the toolbar releases its busy state because the unlock restores each previous disabled flag, even if a probe just changed access. Show no old permission rows while awaiting the current status.

## Tried and ruled out
Refreshing the status alone passed the isolated check. Calling the same refresh via the actual toolbar exposed a second state change. The shared feedback helper restored the disabled flag from before the request after the new status had already been rendered. Changing the server permission policy would not address the UI state.

## Watch out
Test both directions through the command button. Hold the older response until after the newer one and include a failed read after a successful one. A failed list read is not proof of an empty inventory.

In the code: ui/cfg/network_shares.js (nsReprobe, nsLoadStatus), ui/js/config/feedback.js (busy), ui/config_network_shares_browser_test.go (TestConfigNetworkSharesMissingRootIsReadOnlyBrowser).
