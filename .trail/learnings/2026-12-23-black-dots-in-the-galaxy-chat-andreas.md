---
title: "Black dots in the Galaxy chat scene come from undefined shader values, not from the pictures"
author: Andreas
date: 2026-12-23
branch: galaxy-overhaul
id: l-7c6e4773
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - documentation/chat-soundscapes.md
  - documentation/manuals/de/04-webui.md
  - documentation/manuals/en/04-webui.md
  - ui/AGENTS.md
  - ui/chat_galaxy_browser_test.go
  - ui/chat_galaxy_regression_test.go
  - ui/css/chat-themes.css
  - ui/css/chat.bundle.css
  - ui/img/galaxy/CREDITS.md
---

## Decided
- The Galaxy chat scene integrates light paths once into a lookup table instead of marching rays per pixel, because the bending depends only on the angle between ray and hole. A weak built-in graphics chip draws it in about 13 ms at 1080p that way.
- Shaders of the scene read textures inside branches with an explicit level (`textureLod(..., 0.0)`) and clamp a varying before `pow`.
## Tried and ruled out
- Plain `texture()` inside a branch: undefined derivatives gave scattered black dots.
- `pow(1.0 - v, n)` without a clamp: with multisampling a varying slightly leaves its range at mesh edges, the result is NaN, and the bloom spreads it into dark dotted circles.
## Watch out
- `renderer.info` resets on every render call. For counts of a whole picture set `info.autoReset = false` and reset it once per picture.
In the code: `ui/js/chat/galaxy-hole.js`, `ui/js/chat/galaxy-post.js`, `ui/js/chat/galaxy-scene.js`.
