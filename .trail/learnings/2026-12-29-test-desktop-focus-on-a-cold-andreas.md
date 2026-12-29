---
title: Test desktop focus on a cold launch and with reduced motion
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-8634356a
scope: repo
status: active
src: agent
---

## Decided
Exercise the cold Start menu path, close and reopen, and check the actual focus target under reduced motion. A working shortcut after another app was open is evidence of a shared dependency, not proof the first app loaded it.

## Tried and ruled out
Preloading music player assets in the desktop fixture concealed the missing standalone stylesheet. Opening Tasks first made keyboard submenus work immediately. The next launch lost all named buttons because the player close event left its old portal attached. The settings fixture also passed with animations switched off. Browser reduced motion is different: the shell briefly transitions inherited visibility, so the first focus attempt still sees hidden navigation even where every button looks usable a frame later.

## Watch out
A true expanded attribute does not prove a submenu is visible. Check layout and focus. Compare the same action before and after independent app launches, and inspect inherited visibility during the event before adding a retry timer.

In the code: ui/desktop_webamp_accessibility_browser_test.go and ui/desktop_aurora_browser_test.go exercise these paths. Check TestDesktopAuroraBrowser with the real app loader.
