---
title: "System World: what is drawn at the height of the sea must respect the race boat, and every quality needs its own shadow programs"
author: Andreas
date: 2026-12-24
branch: sysworld-island
id: l-8484dacd
scope: repo
status: active
src: agent
---

## Decided
- Each quality level gives the renderer its own shadow type number. The number of shadow cascades is baked into a shader chunk that three.js does not include in its program key. With one shared number a change to low quality kept drawing with the programs of high quality, and now and then threw in the render loop.
- The light of the lighthouse on the waves belongs to the sea's own shader.
- The first picture is rendered behind the arrival screen before it lifts. Otherwise the first frame, which compiles and uploads for over a second, shows as a hole.
- Someone who picks the quay from the list of islands ends in front of the boat, looking down at it. Someone who comes home by water looks at the city.
- The app takes the height its window has. A phone held sideways leaves about 230 pixels.

## Tried and ruled out
- A flat glitter plane under the lighthouse beam: it cut through the waves and looked like scraps of paper.
- A fixed minimum height of 280 pixels: the app slid under the task bar and the arcade games lost their lower edge, where the player stands.

## Watch out
- Sea animals under water are drawn at the height of the surface. The boat's cockpit floor lies lower, so a fish under the boat swam in the footwell until it got the same hull cut as the sea.
- An audio context that is closed while a resume is still waiting rejects that promise. Catch it.

In the code: `shadowType` in `sysworld-light.js`, `swWakeTower` in `sysworld-sea-shaders.js`, `firstLight` in `sysworld-scene.js`, `visit.home` in `sysworld-visit.js`, `outsideHull` in `sysworld-sealife-shaders.js`, the `max-height: 330px` container rules in `desktop-app-sysworld.css`.
