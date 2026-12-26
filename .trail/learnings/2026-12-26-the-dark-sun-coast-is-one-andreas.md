---
title: The Dark Sun coast is one picture per light source and the page mixes the lights by the hour
author: Andreas
date: 2026-12-26
branch: dark-sun-overhaul
id: l-3854b11a
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - documentation/manuals/de/04-webui.md
  - documentation/manuals/en/04-webui.md
  - ui/AGENTS.md
  - ui/chat_darksun_browser_test.go
  - ui/chat_darksun_regression_test.go
  - ui/chat_papyrus_regression_test.go
  - ui/chat_regression_test.go
  - ui/css/chat-header-controls.css
  - ui/css/chat-themes.css
---

## Decided
- The coast is rendered once per light source (sky, sun, lava, sphere, every fire bowl) as grey pictures, and the shader adds them in the
  colours of the hour. That gives a day, a night, single burning bowls and a red eruption from one render. A tinted finished picture
  could only ever change its overall colour.
- The moving bronze sphere is built and lit in the browser with the same camera as the render, so it turns freely and still stands in
  the hands of the rendered figure.
- The sun stays eclipsed at every hour. The clock moves its height and colour, because an uneclipsed noon would have been another theme.
- A red sky and ash always mean a failure. Activity shows as fire, turning rings and a glowing core, so nobody reads work as an error.
- Phones show the sphere large with the sun behind it, and the greeting card moves down. Shrinking the wide picture made both tiny.

In the code: `ui/js/chat/dark-sun-world.js`, `ui/js/chat/dark-sun-sky.js` (`hour`), `ui/js/chat/dark-sun-sphere.js`,
`ui/js/chat/dark-sun-scene.js`, `ui/img/dark-sun/coast.json`, `assets/chat-dark-sun/build_coast.py`.

## Tried and ruled out
- More antialiasing against flickering thin bronze edges did nothing: the reflections were brighter than white and one pixel wide.
  Darkening grazing angles and limiting the outgoing light in the material fixed it.
- A plain glow for the working core washed out to a pale ball. Dark cells with bright seams between them read as a small sun.
- Wind made by swelling an even noise recording was heard as a synthetic sweep; a take with real gusts was needed.

## Watch out
- The page takes every position from `coast.json`. Moving the camera or a bowl means rendering the channels again.
