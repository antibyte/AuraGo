---
title: "The Black Matrix rain reads a fully painted city, and small living things need their own clear view"
author: Andreas
date: 2026-12-26
branch: black-matrix-overhaul
id: l-90688992
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - documentation/chat-soundscapes.md
  - documentation/manuals/de/04-webui.md
  - documentation/manuals/en/04-webui.md
  - ui/AGENTS.md
  - ui/chat_regression_test.go
  - ui/css/chat-themes.css
  - ui/css/chat.bundle.css
  - ui/css/chat.css
  - ui/frontend_optimization_test.go
---

## Decided
- Paint the whole city first and let the rain sample it cell by cell (`ui/js/chat/black-matrix-world.js`, program `code`). A sign takes brightness and hue from the picture behind it, because a rain with its own colours looks like wallpaper and hides the houses. The answer then only opens a hole (`HOLES`), the city behind it is already there.
- Draw every window lit in the sheets and give each one a number in a light map (`*-light.webp`, green channel). The page switches the power per number and computes the light on walls and street from it. One picture covers every hour, a power cut and the return of the lights house by house.
- Give walkers, cat, scooter and drone a small round clear view that moves with them (`REAL` in `ui/js/chat/black-matrix-scene.js`).
- Name scene sounds `metro` and `storm`, not `train` and `thunder`: the texts `chat.soundscape_sound_train` and `chat.soundscape_sound_thunder` speak of the biscuit train and of dunes.
## Tried and ruled out
- Figures drawn only as code: a person of 90 pixels is ten signs high and cannot be recognised, brighter colours did not help.
- Finding windows by amber alone: laundry, brass and posters became windows. `build_art.py` asks for a share of really bright lamp light (`hot`) and cuts thin leaves off (`clean`).
- Mixing the light veil behind the chat text evenly over bright pixels: the rising words turned grey. Bright pixels get less of the veil.
## Watch out
- `AuraGoBlackMatrix.debug()` stops the frame loop. After a resize the canvas stays black until `sync()` runs; that is no bug of the page.
- A tool that reports its end while no answer is running still needs its sign. Close an unreported sign only after some seconds.
In the code: `ui/js/chat/black-matrix-scene.js`, `ui/js/chat/black-matrix-world.js`, `assets/chat-black-matrix/build_art.py`, `ui/js/chat/soundscape.js`
