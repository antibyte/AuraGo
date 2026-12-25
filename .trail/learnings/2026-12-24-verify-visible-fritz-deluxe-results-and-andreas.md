---
title: Verify visible Fritz Deluxe results and keep live controls clickable
author: Andreas
date: 2026-12-24
branch: main
id: l-1c7667b1
scope: repo
status: active
src: agent
touches:
  - documentation/desktop-icon-themes.md
  - documentation/findit.md
  - documentation/fritz-deluxe.md
  - documentation/manuals/de/31-pixel.md
  - documentation/manuals/en/31-pixel.md
  - documentation/wasbas.md
  - internal/agent/AGENTS.md
  - internal/agent/minimal_loop.go
  - internal/agent/minimal_loop_stream.go
  - internal/agent/minimal_stepfun_stream_test.go
---

## Decided
Check rendered visibility and real button interaction when testing a live router dashboard. Preserve the existing callback button while its number and authorization are unchanged. Keep decorative switch parts out of hit testing because clicking the middle of the guest toggle timed out in the browser fixture.

## Tried and ruled out
Checking the hidden attribute alone passed while the screenshot still showed an empty-result panel alongside matching devices. Later display rules won the CSS cascade. Rebuilding the same callback on a fast cached return also detached the button between locating it and clicking it.

## Watch out
A passing fixture with an empty cache misses the second render. Return to the overview after visiting Internet. Combine a text query with a device or call filter, then inspect layout boxes as well as result counts.

In the code: ui/css/desktop-app-fritz-deluxe.css, ui/js/desktop/apps/fritz-deluxe.js (updateOverview and filterRows), ui/desktop_fritz_deluxe_browser_test.go (TestDesktopFritzDeluxeBrowser).
