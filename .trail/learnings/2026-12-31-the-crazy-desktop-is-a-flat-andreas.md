---
title: The Crazy desktop is a flat paper theatre and measures the display before it lowers its quality
author: Andreas
date: 2026-12-31
branch: crazy-rework
id: l-066b4759
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/theme-fx/crazy.js
  - ui/css/desktop-theme-crazy.css
  - ui/css/desktop-app-common.css
  - ui/js/desktop/core/desktop-foundation.js
---

## Decided

- Crazy is a flat paper theatre: engraved cut-outs on plain WebGL2, shell parts as nine-slice pictures, window acts as pictures in the effect layer on `transform` and `opacity`.
- The scene lowers its resolution only when frames take clearly longer than the natural interval of the display, measured before the first picture (same rule as Orbit).
- A skin whose taskbar stands higher than its box sets `--vd-icon-reserve`; the icon grid reads it.
- Titles use a slab serif of the device and fall back to the bundled Special Elite. No font was downloaded.

## Tried and ruled out

- Counting frames longer than a fixed 60 fps budget: a remote desktop shows 32 fps at most, so the picture fell to 62 % resolution although a frame cost 0.4 ms.
- Colouring opened `select` lists per theme: the page style sets `--bg-secondary` and `--text-primary` on hover and focus, so every light desktop theme had dark lists. The two tokens are mapped once in `desktop-app-common.css`.
- Rockwell with Georgia as the only fallback: Rockwell is present with Office or on a Mac, so other computers lost the look.

## Watch out

- The Crazy page colour is darker than white. Inks shared by the light themes (EasyDrag, Code Studio) can miss 4.5:1 or the distance between two categories here; run their colour tests after every token change.
- The window acts and the skin carry the same times. Change both together.
- Users who already run Crazy keep their old wallpaper until they pick the theme again.
