---
title: "The page script, not the app's SDK, reports clicks and Escape so that all desktop menus close"
author: Andreas
date: 2026-12-24
branch: claude/determined-poitras-f7d82e
cost: { minutes: 73, tokens: 627535 }
id: l-e183e6c6
scope: repo
status: active
src: agent
touches:
  - internal/server/desktop_sdk_channel.go
  - ui/js/desktop/apps/quickconnect-launchpad-chat.js
  - ui/js/desktop/core/sdk-events-bootstrap.js
---

## Decided
The report of presses and Escape inside an app moved from the app's SDK into the small script that the server puts into every app and widget page. Apps without the SDK, and widgets that belong to no app, never reported anything, so the menus of the desktop stayed open there. The script reaches published apps without republishing, like the SDK.

The report carries a mark for real input. An app also clears its own context menu by program, often while it starts, and that must not close the start menu the user has just opened.

Every connected page learns whether a context, window or start menu is open, not only the page whose menu it is. A page that connects while a menu is open is told at once, because an app that finishes loading takes the keyboard.

In the code: `reportInput` in `internal/server/desktop_sdk_channel.go`, `closeShellMenus` and `reportShellMenus` in `ui/js/desktop/apps/quickconnect-launchpad-chat.js`, `closeTopShellLayer` in `ui/js/desktop/core/sdk-events-bootstrap.js`, test `TestDesktopShellMenuDismissBrowser`.

## Tried and ruled out
Considered, not built: extending the report in the SDK. It leaves pages without the SDK out, and two places would then decide about the same Escape press.
Considered, not built: letting the desktop treat every request to clear a context menu as input. The test with a clear by program shows why.

## Watch out
There was a second cause. After a click on the menu bar the keyboard is with the desktop, and the desktop passed Escape on to the active app before it looked at its own menus. Reporting from the page alone does not fix that.
The page learns of an open menu through a message, so an Escape press within a few milliseconds after the menu opens can still reach the app. A test has to wait briefly; a person never gets there.
The start button in the dock of the Fruity theme moves under the pointer. Tests should use the one in the menu bar.
Not covered: frames without this script (Store and container apps, Ziro Designer) and frames nested inside an app.
