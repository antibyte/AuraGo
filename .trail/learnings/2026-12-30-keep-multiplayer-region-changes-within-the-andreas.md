---
title: Keep multiplayer region changes within the right profile origin
author: Andreas
date: 2026-12-30
branch: main
cost: { minutes: 28, tokens: 21122 }
id: l-5d3bbcba
scope: repo
status: active
src: agent
touches:
  - "ui/js/desktop/apps/voxel-territory/online-menu.js#roster"
  - "ui/js/desktop/apps/voxel-territory/game.js#mountGame"
  - ui/js/desktop/apps/voxel-territory/online-profile.js
---

## Decided
Use the selected dedicated host as the browser origin for each Voxel Territory lobby. Desktop and Sites choose a host before opening its page. OpenGame already runs in an embedded sandbox. Switch its roster in place and keep the selected server for connection failures in game.js.

## Tried and ruled out
A single cross-origin lobby on the German host would store a second US identity there and require additional trusted origins. Redirecting the embedded game would leave the original browser storage behind. Keep IndexedDB records scoped to the exact server and only carry language and spectator intent in dedicated URLs.

## Watch out
Discard responses from a detached roster. Disable the region fieldset during profile creation or recovery until the player acknowledges the one-time code. Verify by delaying the first server response, switching twice, then restoring separate test profiles on each server.
