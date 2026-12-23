---
title: Wait for the first cable playlist and proxy external HLS from the start
author: Andreas
date: 2026-12-23
branch: main
cost: { minutes: 28, tokens: 138855 }
id: l-7111000e
scope: repo
status: active
src: agent
touches:
  - internal/server/desktop_fritz_deluxe_tv.go
  - ui/desktop_fritz_deluxe_browser_test.go
---

## Decided

Separate tuner startup from Internet TV failures. A cable playlist 404 immediately followed by a stop 404 for the same ID can mean FFmpeg exited before writing the first segment. Check the deployed asset digest and the tuning fixes first. Keep startup on the initiating request until the atomic playlist appears, with the session lock released so the viewer can still stop or disconnect.

## Tried and ruled out

A same-origin media fixture let Internet TV pass even when a real station failed. With connect-src restricted to self and blob, an external HTTPS playlist triggered a policy violation before the player could recover. The shared public proxy handles HLS from the first request. Native HTTPS video still has its direct path.

## Watch out

Exercise both players with an external-looking catalog URL served by a local proxy fixture. Count policy violations even if playback eventually succeeds. A canceled start has no lease to delete. Only an acquired lease participates in handoff and conversion.

In the code: internal/server/desktop_fritz_deluxe_tv.go, ui/js/desktop/apps/teevee-playback.js, TestFritzDeluxeTVStartup and TestDesktopFritzDeluxeShellBrowser.
