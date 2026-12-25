---
title: The storm behind the sand ship only glows while the agent works; bolts are kept for failures
author: Andreas
date: 2026-12-25
branch: sandstorm-overhaul
id: l-72d088bb
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - assets/chat-sandstorm/AGENTS.md
  - assets/chat-sandstorm/build_art.py
  - assets/chat-sandstorm/build_sounds.py
  - assets/chat-sandstorm/sheets/camel.webp
  - assets/chat-sandstorm/sheets/dune_far.webp
  - assets/chat-sandstorm/sheets/dune_front.webp
  - assets/chat-sandstorm/sheets/dune_mid.webp
  - assets/chat-sandstorm/sheets/dune_near.webp
  - assets/chat-sandstorm/sheets/dune_track.webp
---

## Decided
- `ui/js/chat/sandstorm-scene.js`: a busy storm sets only `rt.flash` (silent sheet lightning). `strike()` with bolt and
  `scene:thunder` runs for failed tools and errors alone, because users read a bolt as "something went wrong".
- Every chat theme that uses `rail-interface.js` must be listed in `isDesktopView()` in
  `ui/js/chat/main/i18n-ui-chrome.js`; otherwise the composer's Tools button does nothing on wide windows.
- Music from YuE2: `duration_seconds` is a hard cap, so pieces are requested with 600 s and shortened inside on whole bars
  (`SONGS` in `assets/chat-sandstorm/build_sounds.py`). A finished piece keeps its own ending.
## Tried and ruled out
- Two moving samples for the outline of the storm wall in `ui/js/chat/sandstorm-world.js`: every curl was seen twice. The
  outline now comes from one calm sample, only the inside streams.
- Value noise for large soft dust areas: it shows square blocks. Gradient noise does not.
- Asking YuE2 for 150 or 360 s: the pieces were cut off in the middle of a phrase.
## Watch out
- rod's `MustWait` treats a non-empty string as false; end such conditions with `!!`.
