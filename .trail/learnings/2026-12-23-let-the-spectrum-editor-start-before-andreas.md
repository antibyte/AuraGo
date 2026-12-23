---
title: Let the Spectrum editor start before typing the tape command
author: Andreas
date: 2026-12-23
branch: main
id: l-43791d39
scope: repo
status: active
src: agent
touches:
  - internal/wasbas/examples/zxspectrum/keys.bas
---

## Decided

Wait for the Spectrum line editor before typing the tape command. Verify a program's effect on the emulated machine as well as the media directory.

## Tried and ruled out

Starting the keyboard sequence as soon as the ROM had assigned PROG lost the first keyword during startup. The ROM saw J as the last key, but the edit line started with just two quotation marks. Waiting through the transition into the editor let the same program load and execute.

## Watch out

A visible file name or an empty keystroke queue can conceal this failure. Check both the next CODE block in RAM and the border color after BASIC runs.

In the code: internal/wasbas/examples/zxspectrum/deck.bas checks PROG, E_LINE and interrupt readiness in BootDeck. TestSpectrumMediaBoot in internal/wasbas/examples/media_test.go exercises LOAD followed by BORDER. Run go test ./internal/wasbas/examples -run TestSpectrumMediaBoot after regenerating the gallery.
