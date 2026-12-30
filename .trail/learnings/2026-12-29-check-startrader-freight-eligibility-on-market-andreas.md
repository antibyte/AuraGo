---
title: Check StarTrader freight eligibility on market refresh
author: Andreas
date: 2026-12-29
branch: main
cost: { minutes: 30, tokens: 92491 }
id: l-f83b5739
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/startrader/screens-market-deals.js
  - ui/js/desktop/apps/startrader/screens-guide.js
  - ui/js/desktop/apps/startrader/screens-hub.js
  - scripts/test-startrader-screens.mjs
---

## Decided
In StarTrader, check ST.deals.plans when the market refreshes. The welcome card and coach can reuse that answer once the market tab is mounted. A player with only a single affordable deal can still use its button.
## Tried and ruled out
The existence of a planner button or an ST.deals.best row cannot establish that a freight order is executable. With seed starter22 and 125 credits, the rounded forecast can fall below the freight threshold while a single trade still qualifies. Rehearsing the order on every 150 ms coach poll would repeatedly price the same cargo.
## Watch out
The first coach render also runs while the hub is opening. Check both the welcome card and the subsequent hint after switchTab. Exercise a small budget and a regular one in scripts/test-startrader-screens.mjs.
