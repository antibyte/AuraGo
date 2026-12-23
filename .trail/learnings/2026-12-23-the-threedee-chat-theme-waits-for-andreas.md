---
title: The ThreeDee chat theme waits for all shaders before its first picture
author: Andreas
date: 2026-12-23
branch: threedee-overhaul
id: l-6ab38408
scope: repo
status: active
src: agent
touches:
  - ui/js/chat/threedee/stage.js
  - ui/js/chat/threedee-shader.js
  - ui/js/chat/theme-optics-recipes.js
  - assets/chat-threedee/check_robot.py
---

## Decided
- The ThreeDee chat theme draws no picture until both robots are loaded and every shader program is ready. The reason: any earlier draw makes the browser finish the shader builds on the main thread, and that froze the chat for up to 3 s in one piece (about 7 s in total). In the code: `prepare()` and `compile()` in `ui/js/chat/threedee/stage.js`, the `warm` block in `render()` of `ui/js/chat/threedee-shader.js`.
- The theme has no theme-optics recipe, because the duel or its still picture fills the page and a second WebGL context alone cost 1.2 s at the start. In the code: `ui/js/chat/theme-optics-recipes.js`.

## Tried and ruled out
- Blaming a busy machine for the freeze: a start profile showed the reflection pass (2.8 s) and the main pass (1.5 s) waiting for shaders.
- Reading the uniforms of each program as soon as that one program is ready: it still blocked 625 ms while other programs were compiling. Only do it when all programs report ready.

## Watch out
- A new material or render pass must be part of the compile step, otherwise its first use stutters. `TestThreeDeeCombatBrowserSmoke` fails when the fight adds a program.
- A rebuilt robot model is never byte-identical, because Blender packs the texture islands differently. Compare the contact sheets of `assets/chat-threedee/check_robot.py`, not hashes.
