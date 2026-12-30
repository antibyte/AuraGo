---
title: Keep reopened confirmations intact when an older close event arrives
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-e3291838
scope: repo
status: active
src: agent
touches:
  - ui/desktop_docker_manager_browser_test.go
  - ui/js/desktop/apps/docker-manager-dialogs.js
  - ui/js/desktop/apps/docker-manager-shell.js
---

## Decided
Ignore the previous native close event when the shared dialog is already open again. Close notifications are queued. A confirmation may open another prompt from the promise continuation before that event runs.

## Tried and ruled out
Waiting for the dialog to disappear did not solve a sporadic missing name field. Opening the next confirmation in the same frame and waiting for the old close event reproduced a blank modal and a lost keyboard target.

## Watch out
Clean up hidden form data immediately on dismissal. A delayed cleanup must never remove the next prompt or move its focus and notifications back to the application. Exercise both a canceled volume dialog followed by Delete and canceling the second of two discard prompts.

In the code: TestDesktopDockerManagerBrowser in ui/desktop_docker_manager_browser_test.go exercises the shared dialog in ui/js/desktop/apps/docker-manager-dialogs.js and the notifier in docker-manager-shell.js.
