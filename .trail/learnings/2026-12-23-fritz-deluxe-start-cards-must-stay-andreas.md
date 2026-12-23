---
title: Fritz Deluxe start cards must stay usable during slow router requests
author: Andreas
date: 2026-12-23
branch: main
cost: { minutes: 30, tokens: 95710 }
id: l-1474d6b0
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/fritz-deluxe.js
  - internal/server/desktop_fritz_deluxe.go
  - ui/desktop_fritz_deluxe_browser_test.go
---

## Decided
Paint navigation and the chosen layout as soon as the session status is known. Fill each card when its data arrives. Use independent lightweight reads under one router session, checking revision and client identity before caching replies. Defer media scripts to the TV page.

## Tried and ruled out
Launching the original four fetches together still left the full page waiting for the slowest reply. The handler also serialized the underlying router calls. Delaying one host count made the issue repeatable in both layouts. The count itself never needed a full Mesh topology, DHCP configuration or channel list.

## Watch out
A quick response fixture hides this type of regression. Hold discovery and network reads behind separate gates, exercise layout changes and check the focused button after a late response. A summary cannot serve as editable detail data.

In the code: ui/js/desktop/apps/fritz-deluxe.js (navigate, updateOverview), internal/server/desktop_fritz_deluxe.go (overview), ui/desktop_fritz_deluxe_browser_test.go (TestDesktopFritzDeluxeShellBrowser).
