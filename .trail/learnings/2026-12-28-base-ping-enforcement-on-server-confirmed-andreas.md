---
title: "Base ping enforcement on server-confirmed play intent, including queued players"
author: Andreas
date: 2026-12-28
branch: main
id: l-981b10c5
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - documentation/voxel-territory.md
  - scripts/AGENTS.md
  - scripts/build-voxel-territory-physics.mjs
  - scripts/build-voxel-territory.mjs
  - scripts/test-voxel-territory-contact.mjs
  - scripts/test-voxel-territory-integrity.mjs
  - scripts/test-voxel-territory-physics.mjs
  - scripts/test-voxel-territory-presentation.mjs
  - scripts/voxel-territory-physics.rs
---

## Decided
Keep active-player admission and the persistent high-ping policy tied to the server's confirmed intention to play. A player waiting for a respawn is still a contender. Someone watching freely who requests a slot for next round immediately becomes subject to the ping checks.

## Tried and ruled out
Basing the exemption on the camera allows a queued player or a reconnect to bypass the rule. A nine-input replay window also discarded valid unacknowledged movement on long round trips, causing repeated backward corrections even on a predictable path.

## Watch out
Do not use the VPN provider's hop estimate as the application round trip. Test warnings, recovery and the transition from neutral viewing with a delayed echo in both transports. Keep the replay window separate from the number of inputs transmitted on each update.

In the code:
- `ui/js/desktop/apps/voxel-territory/playback.js` bounds walking correction in `localPose`. `updateNetwork` in `ui/js/desktop/apps/voxel-territory/game.js` shows the server's warning.
- `ui/js/desktop/apps/voxel-territory/online-play.js` replays at most 30 pending commands and sends three.
- The sibling server owns the welcome and next messages in runtime/room.js and measures the connection in src/network.rs. Its spectator and reconnect tests cover both directions.
