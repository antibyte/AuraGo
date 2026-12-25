---
title: "System World: what is drawn at the height of the sea must respect the race boat, and every quality needs its own shadow programs"
author: Andreas
date: 2026-12-24
branch: sysworld-island
id: l-8484dacd
scope: repo
status: active
src: agent
touches:
  - scripts/test-system-world-draws.mjs
---

## Decided
- Each quality level gives the renderer its own shadow type number. The number of shadow cascades is baked into a shader chunk that three.js does not include in its program key. With one shared number a change to low quality kept drawing with the programs of high quality, and now and then threw in the render loop.
- The light of the lighthouse on the waves belongs to the sea's own shader.
- The first picture is rendered behind the arrival screen before it lifts. Otherwise the first frame, which compiles and uploads for over a second, shows as a hole.
- Someone who picks the quay from the list of islands ends in front of the boat, looking down at it. Someone who comes home by water looks at the city.
- The app takes the height its window has. A phone held sideways leaves about 230 pixels.
- Materials used once to bake a texture are disposed after the driver has reported on their programs, not right after the last draw.
- Shaders compiled ahead use the same geometry as the later draw. Its attributes are part of the program, so a bare triangle without normals compiled a second program and the head start was lost.

## Tried and ruled out
- A flat glitter plane under the lighthouse beam: it cut through the waves and looked like scraps of paper.
- A fixed minimum height of 280 pixels: the app slid under the task bar and the arcade games lost their lower edge, where the player stands.
- Asking for the WebGL error after every call: loading slowed down so much that the error no longer came, and the timed runs hit their limit.
- Chrome's log on standard error: it holds no messages of the page when headless.
- Deleting the programs that were linked first in the side experiment: those were done already, and no error came. The last ones have to go.

## Watch out
- Sea animals under water are drawn at the height of the surface. The boat's cockpit floor lies lower, so a fish under the boat swam in the footwell until it got the same hull cut as the sea.
- An audio context that is closed while a resume is still waiting rejects that promise. Catch it.

In the code: `shadowType` in `sysworld-light.js`, `swWakeTower` in `sysworld-sea-shaders.js`, `firstLight` in `sysworld-scene.js`, `visit.home` in `sysworld-visit.js`, `outsideHull` in `sysworld-sealife-shaders.js`, the `max-height: 330px` container rules in `desktop-app-sysworld.css`.
- The error (INVALID_VALUE, "glGetProgramiv: Program object expected") is rare: about one start in ten, mostly on a busy machine. It comes from Chrome 159, which treats a deleted program as finished and then still asks for its details. Newer Chromium source guards against it.
- What names the refused call is the browser's own message over the DevTools protocol (Log.entryAdded).

In the code: `retireMaterials` in `sysworld-compile.js`, `createScreen().geometry` and `createVolumes` in `sysworld-sky-panorama.js`, `warm` in `sysworld-sky.js`; guard in `scripts/test-system-world-draws.mjs`.
