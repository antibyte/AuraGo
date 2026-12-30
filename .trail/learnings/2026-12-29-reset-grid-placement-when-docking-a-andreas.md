---
title: Reset grid placement when docking a detail panel over a narrow table
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-5ef45e46
scope: repo
status: active
src: agent
touches:
  - scripts/test-docker-manager-ui.mjs
  - ui/css/desktop-app-docker-manager.css
  - ui/desktop_docker_manager_browser_test.go
  - ui/js/desktop/apps/AGENTS.md
  - ui/js/desktop/apps/docker-manager-views.js
  - ui/lang/desktop/cs.json
  - ui/lang/desktop/da.json
  - ui/lang/desktop/de.json
  - ui/lang/desktop/el.json
  - ui/lang/desktop/en.json
---

## Decided
Test every visible tab by its hit point after opening the panel. Clear grid placement on the narrow overlay before measuring its children, then let tabs wrap and the detail body scroll.
## Tried and ruled out
A successful DOM click and an overflow check on the table both missed this. The overlay still had a desktop grid column and row after switching to absolute positioning. At 390 px the Inspect tab started at x=636 and a real pointer could never reach it. Fixing only the container drawer left two stack tabs unreachable at 320 px.
## Watch out
A focusable pre with its own scrolling can still be clipped by an overflow-hidden ancestor after a status summary is added. Test short windows as well as narrow ones.
In the code: ui/css/desktop-app-docker-manager.css and TestDesktopDockerManagerResponsiveControlsBrowser in ui/desktop_docker_manager_browser_test.go.
