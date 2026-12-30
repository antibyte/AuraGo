---
title: "Finish a pending page layout at the press, before a homepage drag stores its start point"
author: Andreas
date: 2026-12-30
branch: fix/homepage-drag-pending-layout
id: l-74b22ff5
scope: repo
status: active
src: agent
touches:
  - ui/homepage_studio_free_editor_browser_test.go
  - ui/js/desktop/apps/AGENTS.md
  - ui/js/desktop/apps/homepage-studio-canvas.js
  - ui/js/desktop/apps/homepage-studio-drag.js
---

## Decided
A gesture in the Homepage Studio page builder finishes a pending canvas layout at the press, before it stores its start point. The canvas otherwise lays a resized stage out only in the next animation frame. If that frame came after the drag had begun, the scale changed and the drag was cancelled without any message.

In the code: `settle()` in `homepage-studio-canvas.js`, called in `arm()` of `homepage-studio-drag.js`. `TestHomepageStudioDragAfterResizeBrowser` forces the race with synthetic pointer events in one stretch of script.

## Tried and ruled out
Finishing the layout later, just before the first movement counts as a drag. New blocks from the palette then land correctly, but an item already on the page jumps, because its start point was stored in the old scale. The palette case alone does not notice this.

Treating the red GitHub test as a slow runner. The unmodified test failed on Windows and Linux too, in about a third to a half of the runs.

## Watch out
A size change while a drag is running still cancels it. The user decided to keep that. Slowing the browser's CPU down hides the race instead of provoking it, because the layout frame then comes before the press.
