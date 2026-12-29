---
title: Dashboard retries need the original controls before the request starts
author: Andreas
date: 2026-12-29
branch: main
id: l-eadc89a5
scope: repo
status: active
src: agent
touches:
  - scripts/test-dashboard-cronjobs.mjs
  - ui/AGENTS.md
  - ui/css/dashboard.css
  - ui/dashboard_disclosures_browser_test.go
  - ui/dashboard_knowledge_visual_browser_test.go
  - ui/dashboard_overview_browser_test.go
  - ui/js/dashboard/dash-disclosures.js
  - ui/js/dashboard/main.js
  - ui/js/dashboard/sections/audit.js
  - ui/js/dashboard/sections/automations.js
---

## Decided
Keep live dashboard controls mounted during read failures. Retrying must read the same inputs that were present when the request failed, even before rendering can begin.

## Tried and ruled out
Delegating clicks alone leaves a subtler failure. In a browser the retry lost the filter in the outgoing URL, a failed refresh kept the disabled button in its HTML snapshot, and a restored gauge was still drawing on a detached canvas. Reordering rendering could only repair the returned rows.

## Watch out
A successful retry test can pass without an HTTP request if the preceding successful result is still cached. Check the request count, query, canvas identity and live controls after a failure.

In the code: ui/js/dashboard/main.js, ui/testdata/dashboard-recovery.js and TestDashboardRecoveryBrowser.
