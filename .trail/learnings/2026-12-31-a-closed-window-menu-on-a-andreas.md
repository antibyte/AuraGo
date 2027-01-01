---
title: "A closed window menu on a narrow desktop must take no space, or maximized windows stop short of the taskbar"
author: Andreas
date: 2026-12-31
branch: release-gates
id: l-33426bee
scope: repo
status: active
src: agent
touches:
  - ui/css/desktop-windows.css
  - ui/css/desktop-icons.css
  - ui/desktop_overlay_focus_browser_test.go
  - documentation/training.md
  - ".github/workflows/release.yml"
---

## Decided
On narrow and touch screens a closed window menu is removed from the layout. The desktop can scroll sideways there, so an invisible menu near the right edge made it a few pixels too wide. That brought up a scroll bar, the window area lost its height, and a strip of wallpaper stayed visible above the taskbar.

The rule follows the same screen condition that switches the sideways scrolling on.
Before a release, check whether a commit since the last green training check changed a tool manual or the agent code. If so, regenerate the training data in its own repository, publish it, raise the pin here and only then start the release. The release waits for the training check as well, but only if that check ran for the same commit.

## Tried and ruled out
- Changing the test: its expectation was right. The handle of the plant was reachable by keyboard because it really was visible in that strip.
- Suspecting the plant or a taskbar that grew later: both kept the same place in every measurement.
- Limiting the rule to narrow windows: the desktop scrolls sideways on tablets too, where windows are wider.
- Leaving the red training check for later: it had been red for two days without blocking anything. A late commit with four changed manuals made it a condition of the release.

## Watch out
Hiding something with visibility or opacity keeps its place in the layout. Any closed layer near the right edge can widen the desktop again.

In the code: `.vd-window-menu:not(.open) > .vd-window-menu-popover` in `ui/css/desktop-windows.css`, the scroll rule for `.vd-workspace` in `ui/css/desktop-icons.css`, `TestDesktopPetAndLeafyOcclusionTabOrderBrowser` in `ui/desktop_overlay_focus_browser_test.go`.
- A changed action policy also changes the data, not only the manual catalog: a rotating example picked another read.
- The training repository points at a published AuraGo commit, so AuraGo is pushed first and needs a second push for the pin.

In the code: `documentation/training.md`, `.github/agotrain-revision`, the `verify-source` job in `.github/workflows/release.yml`.
