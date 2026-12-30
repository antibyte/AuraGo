---
title: Open the multiplayer lobby inside OpenGame and validate input locally
author: Andreas
date: 2026-12-30
branch: main
id: l-128d4c5c
scope: repo
status: active
src: agent
touches:
  - documentation/voxel-territory.md
  - ui/desktop_voxel_territory_browser_test.go
  - ui/js/desktop/apps/voxel-territory/AGENTS.md
  - ui/js/desktop/apps/voxel-territory/online-menu.js
  - ui/js/vendor/voxel-territory/game.esm.js
  - ui/js/vendor/voxel-territory/manifest.json
  - ui/js/desktop/apps/voxel-territory/game.js
---

## Decided
Keep the multiplayer lobby inside OpenGame. The game iframe can reach our HTTPS server and use WebTransport or WebSocket. The browser sends the origin of this particular game, so the server must allow that exact origin alongside its own.

In the code: the OpenGame export supplies ctx.multiplayerServer to ui/js/desktop/apps/voxel-territory/game.js. In ui/js/desktop/apps/voxel-territory/online-menu.js handle activation of the default button and run form validation locally. Test with TestDesktopVoxelTerritoryBrowser in ui/desktop_voxel_territory_browser_test.go.

## Tried and ruled out
The standalone site's new tab cannot open in the game iframe. Relying on the submit event alone also failed in a sandbox without allow-forms. Chrome blocked it before preventDefault could run, including when pressing Enter.

## Watch out
A successful main menu or direct server login misses both issues. Check the listing, click Multiplayer on the published page and test clicks, Enter and team chat in a sandbox against an isolated database. A different browser origin has separate profile keys.
