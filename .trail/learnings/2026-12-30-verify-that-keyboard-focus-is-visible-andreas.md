---
title: Verify that keyboard focus is visible in short Desktop windows
author: Andreas
date: 2026-12-30
branch: audit/browser-20261227
cost: { minutes: 16, tokens: 74070 }
id: l-268076ee
scope: repo
status: active
src: agent
touches:
  - ui/desktop_docker_manager_browser_test.go
---

## Decided
In a short Desktop window, check that the focused control is actually reachable. Measure the app after the window title, menu and taskbar have taken their space. Test one unavailable host as well as a healthy list.

## Tried and ruled out
A drawer test passed while the inline stack form had no visible body. Compacting the controls recovered the height. Escape still focused a tab behind the menu because scrolling was suppressed. Checking only the active element missed both failures.

## Watch out
A stack can switch between a tall card and a short row while a pane opens. Follow the same stack key back through Escape. Test the first text line of a tall button or editor, since its geometric center can be outside the visible part.

In the code: ui/desktop_docker_manager_browser_test.go, TestDesktopDockerManagerShortStacksBrowser. Use the existing offline fixture at 568 by 320 and check the hit target with document.elementFromPoint.
