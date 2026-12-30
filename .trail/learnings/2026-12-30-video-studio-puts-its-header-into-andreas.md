---
title: Video Studio puts its header into the window title bar and measures what fits
author: Andreas
date: 2026-12-30
branch: video-studio-titlebar
id: l-5fe33c28
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/video-studio-layout.js
  - ui/js/desktop/core/menus-and-routing.js
  - ui/css/desktop-window-titlebar-slot.css
---

## Decided
Video Studio's header, the window menus and the window buttons share one 44 px row, like Code Studio, because three stacked rows (about 118 px) took height from the editor. The header decides its widths by measuring its real parts and giving them up step by step, not by container queries: in the title bar its room depends on the window buttons of the theme, the AI button and the global menu bar, which no container query of the app can see.

The popovers of the header stay inside the app. Their sizes use container units of the app and it clips them; only their place is computed from the button that opened them.

On the narrowest phones Redo gives way before the project name, because the window menu also has Redo.

## Tried and ruled out
Relying on the title bar slot alone: the launch context of Video Studio did not pass the slot function at all, and the app then silently kept its header below the bar. Every app that wants the slot needs that function in its own launch context.

A header that stops shrinking at the desktop steps: at 700 px the name disappeared completely, at 320 px a sliver of 4 px was left. The steps now end with an icon-only Export and, on phones, without Redo.

## Watch out
A lookup or `contains()` on the app root no longer finds header parts, and a listener on the host does not hear them. The question "is this part of the editor?" must also leave out the window menus inside the header, or Space on a focused menu word plays the film.

In the code: `ui/js/desktop/apps/video-studio-header.js` (`s.q`, `s.qa`, `s.listen`, `P.inside`, `P.fitHeader`, `P.placePopovers`), `ui/js/desktop/core/menus-and-routing.js` (`setWindowTitlebarSlot` in the launch context), `ui/css/desktop-window-titlebar-slot.css` (`data-collapsed`, `--vd-titlebar-slot-edge`). Check: `TestDesktopVideoStudioTitlebarBrowser`.
