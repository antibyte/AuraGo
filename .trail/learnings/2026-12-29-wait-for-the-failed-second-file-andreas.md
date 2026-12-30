---
title: Wait for the failed second file before checking a Docker draft
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-c2094f04
scope: repo
status: active
src: agent
touches:
  - ui/AGENTS.md
  - ui/desktop_app_lifecycle_test.go
  - ui/desktop_docker_manager_browser_test.go
  - ui/desktop_window_file_drop_test.go
  - ui/js/desktop/apps/docker-manager-newstack.js
---

## Decided

An error test that drops two inputs should wait for the visible error naming the failed second file and the re-enabled controls before comparing both old editors. Count the rejected read. Bring the successful first read back only after two animation frames.

## Tried and ruled out

The first, unchanged browser test passed three times on its own after failing in a larger run. A frame was enough to render the busy state but not to finish the first file read. Delaying that read reproduced the failure predictably. Increasing a fixed delay would still guess when the application is ready.

## Watch out

Keep the separate pending-read test. It checks that a half-read pair cannot be submitted, a different condition from retaining an intact pair after failure.

In the code: TestDesktopDockerManagerBrowser in ui/desktop_docker_manager_browser_test.go exercises acceptFiles and readSource in ui/js/desktop/apps/docker-manager-newstack.js.
