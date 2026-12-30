---
title: Keep the multiplayer lobby responsive during cold browser startup
author: Andreas
date: 2026-12-30
branch: main
cost: { minutes: 26, tokens: 236088 }
id: l-d48cdcc1
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/voxel-territory/game.js
---

## Decided
Keep the expensive flyover out of the online roster. A cold browser can receive a good lobby response and still hit its request deadline when software rendering monopolizes the main thread.

## Tried and ruled out
Moving the same export onto a native Linux filesystem did not resolve the cold start. On the isolated test server, the info response was HTTP 200 while an 18-second render blocked its handling. The otherwise identical roster reached the name field in under two seconds with the preview paused. Increasing the network timeout would also delay real connection errors.

## Watch out
A stale DNS record can produce similar symptoms. Verify the destination and TLS independently, then compare the request and browser long-task timelines. The desktop and Sites region picker does not make a request and can retain the flyover.

In the code: ui/js/desktop/apps/voxel-territory/game.js and online-profile.js. Test a direct #multiplayer launch with a cold browser profile against a disposable server, including profile setup and return to the menu.
