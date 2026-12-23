---
title: "Desktop apps that measure their own container need a fixed row in the window, or every small text change lays out the whole app"
author: Andreas
date: 2026-12-23
branch: main
cost: { minutes: 1104, tokens: 2204799 }
id: l-d81817c9
scope: repo
status: active
src: agent
touches:
  - ui/css/desktop-app-video-studio.css
---

## Decided
The Video Studio redesign gives the window content around the app fixed grid tracks, and no container of the app's frame may scroll by itself.
Reason for the first: the desktop's window content is a grid with one automatic row. The app inside is a size container, so to find the row height the browser laid out the whole editor again, with all its container queries, for every changed number. Measured on a busy machine: about 120 ms for one changed value, 0.2 to 3 ms with fixed tracks. Dragging a value went from 250 ms to 31 ms per frame.
Reason for the second: a box with hidden overflow still moves when something inside gets focus or is scrolled into view. The whole workspace slid up by 19 px that way; clipped overflow does not move.

In the code:
- `.vd-window-content:has(> .vs-app) { grid-template: minmax(0, 1fr) / minmax(0, 1fr); }` in `ui/css/desktop-app-video-studio.css`
- `overflow: clip` instead of `hidden` on the frame containers, pinned in `ui/desktop_video_studio_shell_test.go`

## Watch out
- Never enlarge a button's press area with a pseudo-element. The browser reports it as an element of its own, and the browser test library then takes the button for covered and waits until the timeout, although a mouse click works. Three checks in the page (visible, on top, not replaced) looked fine; only asking the browser's debugging interface for the node at that point showed it. Give the button the size itself.
- Another desktop app that is a size container in the same kind of window has the same cost until it gets the same rule. Not checked for the other apps.
- A desktop theme name that does not exist falls back to Standard without any message. Two theme checks passed that way without testing the theme. Real names use underscores (`black_gloss`, `windows_xp`); compare `document.body.dataset.theme` with the name you asked for.
- The Go browser tests skip themselves and still look green unless `AURAGO_RUN_BROWSER_SMOKE=1` is set.
