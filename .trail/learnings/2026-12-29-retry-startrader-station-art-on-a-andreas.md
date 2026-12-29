---
title: Retry StarTrader station art on a cold first visit
author: Andreas
date: 2026-12-29
branch: main
id: l-44156d0c
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/startrader/screens-market-deals.js
  - ui/js/desktop/apps/startrader/screens-hub.js
  - ui/js/desktop/apps/startrader/prop-art.js
---

## Decided
In StarTrader's freight dialog, retry the selected station thumbnail on prop-art changes until its canvas is ready because the first lookup can start an asynchronous download. Remove the listener when the dialog closes.

## Tried and ruled out
Filtering notifications by the station prop ID skipped the first paint because the cache signals a rendered file and tint variant, while the port refers to a prop ID.

## Watch out
A warm cache returns a canvas straight away and hides this failure. Start a fresh browser session, open the freight plan from the welcome card and check the first station before changing buyers.

In the code: ui/js/desktop/apps/startrader/screens-market-deals.js and ui/js/desktop/apps/startrader/prop-art.js
