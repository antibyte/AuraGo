---
title: Wait for the stack save acknowledgement before updating
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-19395c0d
scope: repo
status: active
src: agent
touches:
  - ui/desktop_docker_manager_browser_test.go
  - ui/js/desktop/apps/docker-manager-editor.js
  - ui/js/desktop/apps/docker-manager.js
  - ui/js/desktop/apps/docker-manager-stacks.js
---

## Decided
Wait for the server to acknowledge the stack revision before enabling an update. A conflict dialog closes before the overwrite request finishes. Simulate a delayed acknowledgement explicitly and keep any newer edit unsaved.

## Tried and ruled out
Waiting longer for the health event hid the actual failure. A disabled Save button described both a pending write and a clean draft. An early Update tried another save, returned early and never started an operation.

## Watch out
Keyboard and palette commands can still run when a button is disabled. Guard them at the common save path and communicate pending changes. Release the write before starting the deployment.

In the code: TestDesktopDockerManagerBrowser in ui/desktop_docker_manager_browser_test.go holds the retry PUT. Check save in ui/js/desktop/apps/docker-manager-editor.js and stackOp in ui/js/desktop/apps/docker-manager.js.
