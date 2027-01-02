---
title: "The desktop icon grid measures the taskbar itself, and dock sizes stay fixed numbers"
author: Andreas
date: 2027-01-02
branch: desktop-icon-grid
id: l-8887be16
scope: repo
status: active
src: agent
touches:
  - documentation/desktop-themes.md
  - scripts/build-ui-bundles.js
  - ui/AGENTS.md
  - ui/css/desktop-base.css
  - ui/css/desktop-shell.bundle.css
  - ui/css/desktop-theme-crazy.css
  - ui/css/desktop-theme-giger.css
  - ui/css/desktop-theme-voxel-world.css
  - ui/desktop_icon_layout_browser_test.go
  - ui/js/desktop/bundles/main.bundle.js
---

## Decided
The lowest row of desktop icons stood behind the taskbar in nearly every theme, because only one theme named a reserve. The grid now measures the bar. A skin only names what its picture adds above the bar's box. A place the user chose is never rewritten: an icon that would be hidden is shown in the nearest free cell and returns when the window is tall enough again.

In the code: `ui/js/desktop/core/icon-layout-runtime.js`, `ui/js/desktop/core/desktop-foundation.js` (`renderIcons`), `ui/css/desktop-base.css` (`--vd-icon-overhang`, `--vd-icon-bar-inset`). This replaces `--vd-icon-reserve`, which the learning about the Crazy paper theatre still mentions.

## Tried and ruled out
Measuring a dock like a taskbar: it grows with every open app and folds into a circle when a window covers it, so the icons would jump. Its room is a fixed value instead, and a browser test compares it with the real dock.

## Watch out
One row less moves icons without a saved place to the next column, where a chosen icon may already stand. The layout therefore gives chosen places first and moves the other icon.

The theme sweep fixture (`ui/desktop_theme_sweep_browser_test.go`) builds the shell from the single source files, not from the bundle. Breaking the bundle does not prove that a test fails without the fix; break the source file.
