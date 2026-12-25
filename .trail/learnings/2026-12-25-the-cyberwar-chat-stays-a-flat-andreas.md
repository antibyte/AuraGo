---
title: The Cyberwar chat stays a flat map and shows only real values
author: Andreas
date: 2026-12-25
branch: cyberwar-overhaul
id: l-0bf16d5e
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - documentation/chat-soundscapes.md
  - documentation/manuals/de/04-webui.md
  - documentation/manuals/en/04-webui.md
  - licences/UEBERSICHT.md
  - ui/AGENTS.md
  - ui/chat_cyberwar_regression_test.go
  - ui/chat_regression_test.go
  - ui/css/chat-themes.css
  - ui/css/chat.bundle.css
---

## Decided
- The Cyberwar chat theme stays flat: a 2D world map in raw WebGL2, no three.js, no models. The user asked for a polished
  2D theme, not for a third 3D world. The map is one signed distance field, so the coast stays sharp at every size.
- Home is the city of the browser's own time zone, read locally. Cities at the ends of the arcs are picked by the scene, so
  the picture never claims to show real servers or attackers.
- Instruments show only values from `system_metrics` and `agent_action`. A missing value is a dash, never an invented number.
- The busy sound and the start sounds are composed offline from single generated tones and relay strokes, because the loop
  has to close exactly and the generator does not deliver the sound itself.

## Tried and ruled out
- Asking the sound generator for "ticking data", "computer processing": every take came back as high whistles.
- Decorating the frame in `body::after` without resetting its filter: the shared rule blurs that pseudo-element, so every
  hairline and edge mark turns into a dirty smudge. Set `filter: none` in the theme.

## Watch out
- `assets/chat-cyberwar/build_map.py` and `AuraCyberwarMap.latitude` hold the same projection. Change both together.
- The view ends at the map edge, except near the poles: there the scene moves on over open sea, so that home never slips
  under the header or the composer. Check all zones of `world.json` after a change to the framing.
- `land.webp` must stay lossless, otherwise the coast frays.

In the code: `ui/js/chat/cyberwar-map.js`, `ui/js/chat/cyberwar-scene.js`, `ui/js/chat/cyberwar-instruments.js`,
`ui/css/chat-themes.css`, `ui/img/soundscapes/cyberwar/manifest.json`.
