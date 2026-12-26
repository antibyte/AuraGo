---
title: "The Retro CRT chat is one drawn device, and its land needs lit and dark flanks"
author: Andreas
date: 2026-12-25
branch: crt-overhaul
id: l-06e4c54b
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
  - ui/css/chat-themes.css
  - ui/css/chat.bundle.css
---

## Decided
- The Retro CRT chat theme is one device from 1983: housing, lip, glass and phosphor come from one raw WebGL2 canvas, only
  the controls are pictures rendered in Blender. The user chose the tube terminal over two other directions. Green is the
  start colour, a knob switches to amber and white, because the user wanted green with a switch, and the choice is kept.
- The land needs relief to look fine: flanks facing the light shine, the others stay dark, crests glow. Evenly bright lines
  looked coarse next to the approved picture, however thin they were.
- Glow grows with the square of weak light, so many faint lines side by side make no green fog, only bright ones shine.
- The theme marks its own input hint, because the shared chat code writes the general hint again on every window resize.
  Galaxy, Lollipop and Cyberwar had the same fault and use the same mark now.

In the code: `ui/js/chat/crt-tube.js` (`relief`, `FINAL_FRAGMENT`), `ui/js/chat/crt-scene.js`,
`ui/js/chat/rail-interface.js` (`dataset.themePlaceholder`), `ui/js/chat/main/i18n-ui-chrome.js`.

## Tried and ruled out
- Thinner lines alone: at one device pixel per CSS pixel they flicker, and the land stayed a bright carpet.
- Counting every event stream listener after leaving the theme: the page itself listens too, so the browser test compares
  with the number from before the theme.
- Expecting the lander in a small window: without a free strip beside the chat a comet falls instead, on purpose.

## Watch out
- `ROWS` in `crt-tube.js` must stay even. The plain draws every second line, and the ring of rows only keeps odd and even
  apart with an even count.
- Capture `ui/img/crt/poster-*.webp` again after any change of the look, they stand in when WebGL2 is missing.
- The plastic colour exists twice, in the housing shader and as `housing` / `driveplate` in
  `assets/chat-crt/build_parts.py`. Change both, or the disk drive looks grey beside the housing.
- A preview server with a fixed build version shows old files, because the service worker keeps them per version.
