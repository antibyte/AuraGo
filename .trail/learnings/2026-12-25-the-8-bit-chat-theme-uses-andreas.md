---
title: The 8-bit chat theme uses one shared palette that follows the hour
author: Andreas
date: 2026-12-25
branch: 8bit-overhaul
id: l-da797ec2
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - documentation/chat-soundscapes.md
  - documentation/manuals/de/04-webui.md
  - documentation/manuals/en/04-webui.md
  - licences/THIRD_PARTY_LIBRARIES.md
  - licences/UEBERSICHT.md
  - ui/AGENTS.md
  - ui/chat_regression_test.go
  - ui/css/chat-header-controls.css
  - ui/css/chat-soundscape.css
---

## Decided
- The world PNGs of the 8bit chat theme share one palette, and `ui/js/chat/8bit-world.js` recolours that palette for the hour,
  because the pixels stay hard and a recolour costs about 18 ms every 45 s.
- Campfire and crickets are scene events of `ui/js/chat/8bit-scene.js`, not beds or random sounds of the pack, because the
  fire crackled while the hero was running and crickets sang at noon.
- The slime keeps 8 palette colours of its own (`OWN` in `assets/chat-8bit/build_world.py`), because the shared palette turned it brown.
- `#img-lightbox` stands before the scripts in `ui/index.html`, because the chat runtime looks it up while it loads. Behind
  the scripts, a click on a chat picture opened nothing in any theme.
## Tried and ruled out
- Rounding `--bit-px` to device pixels against hairlines in the frames: the hairlines exist only with the emulated
  `deviceScaleFactor` of the DevTools protocol. With `--force-device-scale-factor` Chrome draws the frames without seams.
- One light box around a whole house: walls and roof tiles counted as windows and turned blue by day.
## Watch out
- Switch the browser cache off when checking a rebuilt world. An old PNG with a new palette shows scrambled colours.
- Vorbis quality 0.6 cut the chip music off at 13 kHz. Keep 4 or more in `assets/chat-8bit/build_sounds.py`.
