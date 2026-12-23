---
title: "The CYD Creator canvas watches its outer box, and widget names carry their own hyphenation points"
author: Andreas
date: 2026-12-23
branch: cyd-polish
id: l-90d5230a
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/cyd-creator-canvas.js
  - ui/js/desktop/apps/cyd-creator-designer.js
  - ui/desktop_cyd_creator_designer_browser_test.go
---

## Decided
- The designer canvas measures and observes its outer box, because the fit changes the zoom, the zoom can add a scrollbar, and a scrollbar changes the inner size: watching the inner size made the canvas resize itself in a loop.
- Long widget names carry soft hyphens in the translations, because palette tiles go down to 100 px and words otherwise break anywhere ("Beschriftun-g"). Only the tile shows them; all other places strip them so that labels and search stay plain text.

## Watch out
- Check marks and switch knobs drawn over an input need `pointer-events: none`, or the browser reports the mark as covering the input and clicks in browser tests fail.
- A test that looks for broken words must take the last box of a character's range: right after a soft hyphen the first box is the hyphen on the line above.

In the code: `fit()` and its `ResizeObserver` in `ui/js/desktop/apps/cyd-creator-canvas.js`; `softLabel` and `label` in `ui/js/desktop/apps/cyd-creator-designer.js`; the word check in `ui/desktop_cyd_creator_designer_browser_test.go`.
