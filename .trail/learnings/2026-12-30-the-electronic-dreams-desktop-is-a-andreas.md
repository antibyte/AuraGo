---
title: "The Electronic Dreams desktop is a flat drawing whose ink is painted by the page, and one switch decides whether its board runs"
author: Andreas
date: 2026-12-30
branch: night-sketchbook
id: l-0b03e785
scope: repo
status: active
src: agent
touches:
  - ".gitattributes"
  - AGENTS.md
  - documentation/desktop-icon-themes.md
  - documentation/desktop-themes.md
  - internal/desktop/icon_theme_settings_test.go
  - internal/desktop/types.go
  - licences/THIRD_PARTY_LIBRARIES.md
  - licences/UEBERSICHT.md
  - scripts/build-desktop-cursors.mjs
  - scripts/build-ui-bundles.js
---

## Decided

The user asked for this theme in 2D with a lot of love for detail and picked the night sketchbook from three directions. So nothing may look rendered: drawn sprites and ink seen straight on. Only figures and objects are pictures; wires, notes and measures are drawn by the page, because they follow every window shape and all sixteen languages. For the same reason the wallpaper stills carry no words. On a software renderer (SwiftShader, llvmpipe) the board does not start and the still stays; tests set `window.__auraDreamsSoftwareGL`. Pencil work is drawn freely and cut out along the window edges at the end of each frame.

## Tried and ruled out

Status colours chosen only for contrast on the paper came too close to the EasyDrag group colours. Setting the muted theme colour again inside menus fails the theme contract, which reads only the root rule.

## Watch out

The browser fixture has no live connection, and a lost connection cuts the current of the machine: a test about the switch sets the connection state in every wait. The paper is darker than white, so inks from other light themes can fall below 4.5:1. The pixel comparison of Standard and Fruity sometimes reports a few pixels at the corner of the start button; run it again before looking for a cause.
