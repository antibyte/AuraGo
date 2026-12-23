---
title: Verify game audio with a short real key press and a meter on the browser output
author: Andreas
date: 2026-12-23
branch: main
cost: { minutes: 8, tokens: 33959 }
id: l-31c67e97
scope: repo
status: active
src: agent
touches:
  - internal/wasbas/examples/pico8/hardware.bas
  - internal/server/wasbas_pico8_browser_test.go
  - internal/server/wasbas_music_browser_test.go
---

## Decided
For a silent game, measure the Web Audio master in the sandbox with normal browser autoplay rules because a guest can schedule notes while the browser is still suspended. Use a short real key press to start playback and clear the meter after the previous sound decays. This exercises the journey from user input to the final mix without audio hardware.

## Tried and ruled out
A successful tracker trace and the mute caption both passed while the first tune was at about -41 LUFS and the other cartridges were silent between effects. Holding a key also hid a missed tap on an alternative keyboard layout.

## Watch out
WasBas evaluates both sides of And. Checking a button index and reading KeyHit in the same expression consumes the press on the first loop iteration, before the matching button. Branch on the index first.

In the code: internal/wasbas/examples/pico8/hardware.bas PollPad, internal/server/wasbas_pico8_browser_test.go TestWasBasPico8Browser and internal/server/wasbas_music_browser_test.go installWasBasOutputMeter.
