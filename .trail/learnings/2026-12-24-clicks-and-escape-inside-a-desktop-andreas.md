---
title: Clicks and Escape inside a desktop app close its context menu because the app reports them
author: Andreas
date: 2026-12-24
branch: claude/priceless-pasteur-8691f8
cost: { minutes: 50, tokens: 598833 }
id: l-321a2784
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/sdk-runtime.js
  - ui/js/desktop/apps/quickconnect-launchpad-chat.js
---

## Decided
The desktop shell never receives a click or key press that lands inside a generated app's frame. The app's SDK therefore reports every real press and every Escape, and the shell closes whatever context menu is open. Closing needs no memory in the frame, so it also works for a menu that another app opened or that was open before the page reloaded. Only keeping the Escape press away from the app needs to know that a menu is open, and only the shell sends that state, because the menu can also close in the shell. Published apps get the fix without republishing, because they load the SDK by address and it is never cached.

In the code: `dismissContextMenu` in `ui/js/desktop/sdk-runtime.js`, `showSDKContextMenu` in `ui/js/desktop/apps/quickconnect-launchpad-chat.js`, test `TestDesktopSDKContextMenuDismissBrowser`.

## Tried and ruled out
Considered, not built: moving the focus to the menu and closing it when the shell loses focus. Every app would see a blur when its menu opens, and an app that cancels mouse presses never takes the focus back, so the menu would stay open there.
Considered, not built: remembering in the frame alone that a menu is open. It goes stale as soon as the menu closes in the shell, and the app then loses one Escape press.

## Watch out
Relayed key presses from the shell are not trusted events and also reach window listeners as plain objects without the usual methods. A key handler in the SDK has to check `isTrusted` first.
After real input moved the focus from one frame to another, Chrome can still name the first frame as the active element of the desktop. Tests should check which frame reports the key instead.
