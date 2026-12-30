---
title: "The Voxel World harbour is one rendered picture per light, painted by a small WebGL2 scene"
author: Andreas
date: 2026-12-30
branch: voxel-harbour
id: l-c66dcacf
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/theme-fx/voxel_world.js
  - ui/css/desktop-theme-voxel-world.css
---

## Decided

The harbour city is path-traced once per light source in Blender and the page mixes the lights by the hour, adds water, boats, gulls, petals, chimney smoke and floating lanterns. Window frames, the shelf and the lanterns are nine-slices from the same Blender kit, so they carry the light of the picture. On a software renderer (SwiftShader, llvmpipe) the scene does not start: the poster stays as the wallpaper and the effects canvas keeps working. Tests that need the scene without a graphics card set `window.__auraVoxelSoftwareGL`.

## Tried and ruled out

A live 3D voxel island (the previous theme) needed three.js, a physics engine and still looked like a toy next to a rendered picture. Vectorising the poster for the small theme picture gave muddy patches and exceeded the 8 KB limit; drawing it on a cube grid worked.

## Watch out

Without a graphics card Chrome cut holes into the wallpaper behind overlapping windows; `will-change: opacity` on `.vd-window` in the theme file prevents it. Status colours are bound from two sides: contrast on the ivory surfaces and distance from the EasyDrag category colours, so run `TestEasyDragCategoryColourTokens` after changing one. Moving the camera or the city means rendering every light again with `assets/voxel-harbour/world/build.sh`.
