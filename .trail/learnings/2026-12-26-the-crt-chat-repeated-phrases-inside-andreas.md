---
title: The CRT chat repeated phrases inside its tracks even while the playlist advanced
author: Andreas
date: 2026-12-26
branch: main
id: l-67b4796b
scope: repo
status: active
src: agent
touches:
  - ui/chat_crt_browser_test.go
  - ui/img/soundscapes/retro-crt/manifest.json
---

## Decided
Keep the familiar CRT timbres and vary both the melody and its backing inside each song. In a long chat, a persistent short figure can sound like a stuck player even when the playback clock advances normally.

## Tried and ruled out
Changing shuffle or adding tracks alone would leave the problem intact. The original three-minute synth recording had a strong spectral recurrence every 13.33 seconds. The chip track replayed about 50 seconds of the same melody over the same sixteenth-note pattern.

## Watch out
A successful transition test only proves that the player advances. Compare separated passages of the decoded audio as well. The other way round, a seek fires another playing event on the same element, so count deck changes when checking rotation.

In the code: `assets/chat-crt/scores.py`, `assets/chat-crt/build_music.py`, `ui/chat_crt_browser_test.go`, `ui/img/soundscapes/retro-crt/manifest.json`.
