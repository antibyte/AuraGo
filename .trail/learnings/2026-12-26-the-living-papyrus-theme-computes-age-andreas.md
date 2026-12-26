---
title: "The living papyrus theme computes age, gold and ink in the painter and keeps ink blots for failures"
author: Andreas
date: 2026-12-26
branch: papyrus-overhaul
id: l-a6c8ba8c
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - documentation/chat-soundscapes.md
  - documentation/manuals/de/04-webui.md
  - documentation/manuals/en/04-webui.md
  - scripts/test-soundscape-scheduler.mjs
  - ui/AGENTS.md
  - ui/chat_regression_test.go
  - ui/chat_sandstorm_regression_test.go
  - ui/css/chat-header-controls.css
  - ui/css/chat-themes.css
---

## Decided
- The painting keeps its sheets clean and the page adds age, gold and ink. Cracks, worn paint, fibres, gold leaf and the light of the hour
  are computed in the painter, because painted wear repeats visibly on every copy of a figure and cannot follow the hour.
- An ink blot always means that something failed. Finished work leaves an offering and a seal, so nobody mistakes activity for an error.
- Night sounds are tied to the clock of the browser instead of the theme: a bed may carry the hours in which it sounds. Crickets at noon
  were the first thing that broke the illusion.
- Text colours are set per surface. The header is dark blue with light ink, every menu that opens out of it is a light sheet, so the menu
  has to set the dark ink again; inheriting it gave pale text on a pale sheet.
- Music is asked for with far more time than it needs, and results marked as cut off are rejected. Shortening happens only inside a piece.

In the code: `ui/js/chat/papyrus-world.js`, `ui/js/chat/papyrus-scene.js`, `ui/css/chat-themes.css` (`--papy-ink`),
`beds[].hours` in `ui/js/chat/soundscape-engine.js`, `SONGS` in `assets/chat-papyrus/build_sounds.py`.

## Tried and ruled out
- Ink drawn from layered noise looked like combed hair or static. Painted blot shapes with a wet edge from the shader look like ink.
- Stretching the sky goddess to the window width made her stars into ellipses. Whole stars are added or left out instead.
- Wing beats cut from a flock of birds sounded like a scratched record. One big bird close to the microphone works.

## Watch out
- Regression tests that pin the end of a theme list break with the next theme. Pin the entry, not the closing bracket.
