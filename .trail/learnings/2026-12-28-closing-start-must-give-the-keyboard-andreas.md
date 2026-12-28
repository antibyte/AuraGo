---
title: Closing Start must give the keyboard to a visible launcher
author: Andreas
date: 2026-12-28
branch: main
id: l-78811482
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/core/sdk-events-bootstrap.js
  - ui/desktop_shell_menu_dismiss_browser_test.go
  - ui/css/desktop-base.css
---

## Decided
Return focus to a rendered Start launcher when Escape closes the menu. Check the recipient of the following real keystroke. A hidden menu alone does not establish that the search field has released the keyboard.

In the code: `wireChrome` in `ui/js/desktop/core/sdk-events-bootstrap.js`, the dock rule in `ui/css/desktop-base.css` and `TestDesktopShellMenuDismissBrowser` in `ui/desktop_shell_menu_dismiss_browser_test.go`.

## Tried and ruled out
Waiting for the hidden attribute still lost input intermittently in Chrome. A capture listener saw both events of the next press land on the hidden search input. The classic Start button had no layout box in the dock, so focusing it did nothing. Lengthening the wait for the frame would never deliver those events.

## Watch out
A successful single run can hide the bug. On a later animation frame Chrome can move focus to the body by itself. Exercise both the classic button and the menu bar, and check the visible focus target before the next key.
