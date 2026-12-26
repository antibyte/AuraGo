---
title: Browser tests of the desktop apps must stay cheap on machines without a graphics card
author: Andreas
date: 2026-12-26
branch: claude/vigorous-morse-a78478
cost: { minutes: 186, tokens: 1270509 }
id: l-6a115f42
scope: repo
status: active
src: agent
touches:
  - ui/desktop_aura_drift_browser_test.go
  - ui/js/desktop/apps/audio-player-viz-gl.js
  - ui/js/desktop/apps/sheets.js
---

## Decided
- Forced 3D quality in the Aura Drift browser tests stays 3D without a graphics card, but the fixture draws it with a quarter of the resolution and gives the page a slow frame clock. Raising the time limits would have hidden the cost: one full ultra frame takes the CPU up to 40 seconds.
- The music player shows its 2D stage on automatic quality when WebGL runs on the CPU. Chrome without a graphics card ignores the "no slow device" request, so the app has to look at the renderer name itself, on a spare canvas.
- Spreadsheet language ids use the form en-US everywhere. The engine rejects the old form enUS since its 1.7 release, for every user in every language.

In the code: `ui/testdata/aura-drift-software-gl.js`, `auraDriftFrames` in `ui/desktop_aura_drift_browser_test.go`, `softwareRenderer` in `ui/js/desktop/apps/audio-player-viz-gl.js`, `localeName` in `ui/js/desktop/apps/sheets.js`.

## Tried and ruled out
- Skipping only the drawing after a slow frame: the simulation ran on while the camera stood still, and the steering test compared two different moments. Holding back the whole frame keeps both together.
- Switching multisampling off to save time: the ultra tier then draws a black picture, because its ambient occlusion needs the multisampled target. No player can reach that combination.
- A smaller shadow map: no measurable gain. After the resolution cut the time goes into building the shaders and into one hidden picture of the whole scene.

## Watch out
- With the slow frame clock a frame comes up to three seconds after the last one, longer when the computer is busy. A test that waits a fixed time for something the game does in its frame loop, such as pausing when another window takes the focus, has to wait for frames instead.
- A canvas keeps the kind of its first context. Ask for the renderer name on another canvas, or the 2D fallback gets no context.
- A failing Must call of the browser library ends the whole shard, so every test after it stays unseen. After repairing one, run the rest of the shard.
- A Linux copy of the sources for test runs has to be complete and with LF line ends, otherwise tests fail that are fine in CI.
