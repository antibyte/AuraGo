---
title: Chat theme scenes start in small steps and mix the light veil behind the text after sRGB
author: Andreas
date: 2026-12-24
branch: lollipop-overhaul
id: l-32fdefaf
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - documentation/chat-soundscapes.md
  - documentation/manuals/de/04-webui.md
  - documentation/manuals/en/04-webui.md
  - ui/AGENTS.md
  - ui/chat_galaxy_regression_test.go
  - ui/chat_regression_test.go
  - ui/css/chat-themes.css
  - ui/css/chat.bundle.css
  - ui/js/chat/bundles/chat-runtime.bundle.js
---

## Decided
- A chat theme scene must build in small steps. Decoding five large pictures and compiling in one go blocked typing
  three times for about a second. `lollipop-scene.js` decodes with `createImageBitmap` (off the main thread) and gives
  the page a turn with `breath()` between environment, bears, each `renderer.initTexture`, shadow and first draw; the
  longest block fell to about 0.4 s. Galaxy and ThreeDee still start in one piece (1.7 s and 2.1 s blocks measured).
- The light veil behind the chat text is mixed after the conversion to sRGB. Mixed in linear light it turned the dark
  chocolate river into milky grey with a visible edge on phones.
## Tried and ruled out
- A weaker or wider veil: the grey stayed, only fainter, because linear mixing lifts dark colours far more than light ones.
- Styling header buttons with `:is(button, a.btn-header, #logout-btn)`: the id gives the whole `:is()` list id
  specificity, so it overrode the soundscape switch and its track vanished in Lollipop and Galaxy.
## Watch out
- Exclude `.chat-soundscape-switch` from header button rules of any theme.
- In the code: `ui/js/chat/lollipop-scene.js`, `ui/css/chat-themes.css`.
