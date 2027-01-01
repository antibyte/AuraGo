---
title: "The Giger dock keeps the hall as pictures per light and draws only glider, hoses and water live"
author: Andreas
date: 2027-01-01
branch: giger-dock
id: l-3615a24c
scope: repo
status: active
src: agent
touches:
  - ".gitattributes"
  - AGENTS.md
  - documentation/desktop-icon-themes.md
  - documentation/desktop-themes.md
  - documentation/manuals/de/04-webui.md
  - documentation/manuals/en/04-webui.md
  - internal/desktop/icon_theme_settings_test.go
  - internal/desktop/types.go
  - licences/THIRD_PARTY_LIBRARIES.md
  - licences/UEBERSICHT.md
---

## Decided
- The user wanted a photorealistic 3D desktop with Giger and Colani influence and chose the dock: a wet hall of ribs and hoses, a seamless white glider floating in it. The two styles stay apart: the hall is dark bone, everything that belongs to the glider, the windows and the symbols is white pearl.
- The hall is path traced once per light and mixed by the hour. Only the glider, its hoses, the water and the dust are drawn live. That gives path-traced light at a fraction of a millisecond per frame.
- The distance of every wall pixel is packed next to the pictures and decides what hides the glider.

## Tried and ruled out
- Dark dots on the white hull looked like broken joint lines or holes in the mesh. Three shader changes did nothing. Painting the hull in one flat colour and then dropping the distance test showed the cause: pixels at the edge of a window pane average the wall and the empty sky, so they claim half the distance and punch a hole. Fixed where the pictures are packed, not in the shader.
- Screen derivatives of an absolute distance vanish on the line itself and break thin joints into dots. Take the derivative of the signed distance.
- Joint width from the viewing distance alone made the joints wide and pale.

## Watch out
- Blender and browser tests on the same graphics card at the same time lose the graphics device.
- Water mirrors are packed with random streaks on the panes, so two runs differ there without any real change.

In the code: `assets/giger-dock/art/pack.py` (`plate`), `ui/js/desktop/theme-fx/giger-dock-shaders.js` (`line`), `assets/giger-dock/AGENTS.md`.
