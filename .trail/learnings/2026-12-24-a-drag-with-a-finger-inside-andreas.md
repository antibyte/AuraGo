---
title: A drag with a finger inside a desktop window has to be held at the window
author: Andreas
date: 2026-12-24
branch: csd-2T
id: l-53d38861
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/code-studio/tab-drag.js
  - ui/js/desktop/apps/code-studio/row-list.js
  - ui/css/code-studio-start.css
---

## Decided
Dragging a tab with a finger is stopped from scrolling by a `touchmove` listener on the window, added only while a tab is held (`tab-drag.js`). The click after a long touch is caught at the document, because by then the menu of the tab lies under the finger.
Lists that change under every key take rows over again (`kind` in `row-list.js`), and the start page is marked with `data-home` on the studio root.

## Tried and ruled out
Listeners for `touchstart` and `touchmove` on the tab strip, `touch-action` on it, and lifting it with `z-index`: inside a desktop window Chrome reported every touch as not cancelable. The frame of the window is drawn by `.vd-window::after` above the content, with `pointer-events: none`, and Chrome then does not ask the elements below it before it scrolls. Hiding that frame or listening on the window both work.
Faster models for the tasks list: the calculation took under 1 ms. The time went into styles.

## Watch out
A `:has()` rule that begins at the root of an app is checked after every change in the window. Three of them for the start page made one row in or out of a list cost 14 ms instead of about 1.5 ms.
Every new element on the desktop costs about 0.1 ms of style work on a busy computer, because of the general selectors in the desktop style sheet. Changing a row is much cheaper than making one.
Chrome's simulated mouse drag delivers no keys. What Escape does in a real drag can be tried with `Input.setInterceptDrags` and `dragCancel`.
