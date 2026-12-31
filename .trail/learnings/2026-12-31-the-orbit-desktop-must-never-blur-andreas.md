---
title: The Orbit desktop must never blur or restyle over its moving scene
author: Andreas
date: 2026-12-31
branch: orbit-rework
id: l-b7a46446
scope: repo
status: active
src: agent
touches:
  - assets/desktop-theme-orbit/AGENTS.md
  - assets/desktop-theme-orbit/README.md
  - documentation/desktop-themes.md
  - scripts/build-desktop-cursors.mjs
  - scripts/build-ui-bundles.js
  - scripts/test-desktop-theme-orbit-assets.mjs
  - scripts/test-ui-regressions.mjs
---

## Decided
The Orbit desktop stuttered because of the shell around the 3D scene, not because of the 3D scene alone. A pointer move wrote two custom properties on the page body, so the browser computed the style of the whole desktop again for every move. Every window, bar and widget blurred the scene behind it, so each new frame of the scene forced all blurs to be computed again. The new theme writes nothing outside its own canvas while the pointer moves or a window is dragged, and no surface of its skin uses a backdrop blur.

The scene paints its slow parts (sky, planet, rings) in thin strips into a backdrop picture and cross-fades two finished backdrops. A frame copies that picture and adds only the few fast things. This keeps full quality on an integrated graphics chip.

In the code: `ui/js/desktop/theme-fx/orbit-scene.js`, `orbit.js`, `ui/css/desktop-theme-orbit.css`; the rules are checked by `TestDesktopOrbitBrowser`.

## Tried and ruled out
Lowering the picture size of the old scene. At a quarter of the pixels a window drag still ran at about 14 frames per second, because the time went into styles and blurs.

Judging speed by the frame rate alone. A remote desktop session shows about 52 frames per second at most, and the old quality ladder took that for a slow graphics chip. The scene now measures the natural pace of the display first.

## Watch out
Frame rates from a software renderer say nothing. Measure on a real chip at rest, with a moving pointer, with open windows and while dragging a window; the drag is the hard case.

The Three.js bundle that carries the Orbit name belongs to Dimension and Giger. Orbit no longer loads it, but deleting it breaks both.
