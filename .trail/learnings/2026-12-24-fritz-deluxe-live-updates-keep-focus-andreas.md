---
title: Fritz Deluxe live updates keep focus and TV playback intact
author: Andreas
date: 2026-12-24
branch: main
id: l-052d535d
scope: repo
status: active
replaces: l-1c7667b1
src: agent
touches:
  - ui/js/desktop/apps/fritz-deluxe.js
  - ui/css/desktop-app-fritz-deluxe.css
  - ui/desktop_fritz_deluxe_browser_test.go
---

## Decided
Keep interactive elements in place across background reads because even a cached response can arrive between focus and click. During TV playback a layout switch updates the preference and navigation only. Re-entering the TV page would stop the decoder and release the tuner.

## Tried and ruled out
Redrawing a callback with the same number detached the button during the return from Internet. Checking hidden attributes missed an empty-result panel still painted over a non-empty list because a display rule overrode it. A decorative pseudo-element also intercepted the center of the guest toggle.

## Watch out
Test both the actual layout boxes and native clicks with a warm cache. Verify the player keeps advancing and monitor the tuner lease across layout changes. Keep decorative targets out of hit testing.

In the code: ui/css/desktop-app-fritz-deluxe.css, ui/js/desktop/apps/fritz-deluxe.js (updateOverview, action and filterRows), ui/desktop_fritz_deluxe_browser_test.go.
