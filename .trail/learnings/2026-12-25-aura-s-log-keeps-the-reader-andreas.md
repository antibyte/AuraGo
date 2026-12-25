---
title: "Aura's log keeps the reader's place alone while it draws"
author: Andreas
date: 2026-12-25
branch: csd-SA
id: l-3d454de7
scope: repo
status: active
src: agent
touches:
  - ui/css/code-studio-aura.css
  - ui/js/desktop/apps/code-studio/aura-log.js
---

## Decided
- `keepAuraPlace()` in `aura-log.js` turns the browser's scroll anchoring off (`overflow-anchor: none`) for the few frames around a drawing and corrects the shift alone. One place is held through a whole chain of drawings.
- `content-visibility: auto` for turns only where `overflow-anchor` is supported.

## Tried and ruled out
- Correcting `scrollTop` after a drawing and leaving the browser's anchoring on: both correct the same shift, the text jumps by up to 1600 px once turns have remembered sizes.
- Choosing a new place with every drawing: a turn that has no text yet is a few pixels high, looks like the best place, and then grows by a screen or two.

## Watch out
- A turn that comes into sight gets its real height in the next frame, not in the forced layout. Give it `is-near` first, then measure.
- `overscroll-behavior: contain` on a nested scroll box takes the wheel even when there is nothing to scroll in it.
