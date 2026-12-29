---
title: Test Escape with the desktop menu that actually owns the key
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-9d26067a
scope: repo
status: active
src: agent
touches:
  - ui/AGENTS.md
  - ui/desktop_shell_menu_dismiss_browser_test.go
  - ui/js/desktop/bundles/main.bundle.js
  - ui/js/desktop/core/sdk-events-bootstrap.js
---

## Decided
Exercise Escape in a filtered Files window through the full desktop with an actual right click and held-key repeats. After one press the menu must be gone while the selected row, its focus and the filter remain. Only a separate press may close the filter.

## Tried and ruled out
The file manager alone passed. Its local fallback menu is different from the one created by the desktop. With the shell loaded a document handler had already marked the menu as closing by the time the file manager checked for an open one. Looking for a visible menu cannot reliably indicate which handler owns the press.

## Watch out
Keep repeated keydowns with the consumer of the first Escape. Retest compact taskbar overflow, embedded frames and the keyboard path when menu code moves between capture and bubble.

In the code: ui/js/desktop/core/sdk-events-bootstrap.js, ui/desktop_shell_menu_dismiss_browser_test.go. Run TestDesktopShellFileMenuEscapeBrowser, TestDesktopCompactTaskbarHiddenPinBrowser and TestDesktopSDKContextMenuDismissBrowser with browser smoke enabled.
