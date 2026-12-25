---
title: Panning beyond a wide EasyDrag flow keeps the minimap intact
author: Andreas
date: 2026-12-24
branch: main
id: l-bb97b63e
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/easydrag-canvas.js
  - ui/css/desktop-app-easydrag.css
  - scripts/test-easydrag-extra.mjs
---

## Decided
Keep the minimap geometry in flow coordinates. Its minimum marker size belongs to the stroke because including a size derived from the viewport in the geometry cache key makes a pan invalidate the cache.

## Tried and ruled out
Frame batching alone was already present when a 48-move middle-button drag across the left edge of a 300-step flow triggered 48 full bounds scans and 78 layer replacements. A short flow or a pan wholly inside the bounds can miss the issue because the minimum marker size never changes.

## Watch out
Exercise a graph wider than 6,720 world units and pan beyond its left edge. Check that the view and minimap scale both change and the SVG elements stay mounted. Changing models at the same revision or collapsing a group still needs a fresh projection.

In the code: drawMinimap in ui/js/desktop/apps/easydrag-canvas.js and TestDesktopEasyDragPanBrowser in ui/desktop_easydrag_pan_browser_test.go.
