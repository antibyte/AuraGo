---
title: Check stacked distortions on flat colour to catch rounding at the lens edge
author: Andreas
date: 2026-12-26
branch: main
id: l-28aa00b2
scope: repo
status: active
src: agent
touches:
  - scripts/wasbas/test-effects-browser.mjs
---

## Decided
Keep an exact solid-colour check alongside the patterned image checks for WasBas distortions. Interpolate the original and the filtered pixel in the shader before the result is rounded for storage.

## Tried and ruled out
Using source-over blending with a premultiplied filtered colour looked fine on the pattern. All twenty effects produced distinct images and the corners stayed put. But stacking them over a flat blue screen changed its checksum on WebGL2. Rounding the translucent inputs independently left a visible rim. Mixing first preserved the exact image on both devices.

## Watch out
A visually plausible thumbnail cannot tell whether a lens introduces colour. Draw the constant input in a separate frame, keep the same back buffer and compare it after the whole stack with a deliberately different tint.

In the code: ui/js/wasbas/runtime/distortions.js uses texelFetch for the unfiltered pixel. Run node scripts/wasbas/test-effects-browser.mjs to check the flat input and draw order on WebGL2 and Canvas2D.
