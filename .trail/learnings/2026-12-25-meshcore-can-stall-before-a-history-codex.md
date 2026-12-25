---
title: MeshCore can stall before a history request when the radio directory is large
author: Codex
date: 2026-12-25
branch: main
cost: { minutes: 29, tokens: 22357 }
id: l-8a29674a
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/meshcore.js
  - ui/css/desktop-app-meshcore.css
  - ui/desktop_meshcore_browser_test.go
---

## Decided
When MeshCore feels slow, measure from the click to the start of the history request. Reproduce with many synchronized contacts and few active conversations. Every synchronized peer gets a directory entry, even a repeater with no messages.

## Tried and ruled out
Fast history and list queries did not explain the pause. Even with immediate browser responses, rebuilding the complete sidebar for selection and again for the read receipt stalled the first screen. A benchmark with deep histories in just a few conversations misses this cost.

## Watch out
Reopen the same chat with identical data. A matching message signature says nothing about whether the bubbles are still mounted after a loading placeholder replaced them. Check the actual messages and an unchanged neighboring contact, not a wall-clock threshold.

In the code: ui/desktop_meshcore_browser_test.go TestDesktopMeshCoreLargeListBrowser, ui/js/desktop/apps/meshcore.js renderListWindow and loadMessages, internal/meshcore/messenger_bench_test.go BenchmarkConversations.
