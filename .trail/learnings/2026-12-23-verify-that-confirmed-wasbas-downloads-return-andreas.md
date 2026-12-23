---
title: Verify that confirmed WasBas downloads return control to the program
author: Andreas
date: 2026-12-23
branch: main
cost: { minutes: 30, tokens: 327190 }
id: l-37fcb868
scope: repo
status: active
src: agent
touches:
  - ui/js/wasbas/runtime/runner.js
---

## Decided
Test file downloads through the complete IDE confirmation round trip. A sandbox that waits for the confirmation can keep drawing while the console is stuck, so checking the downloaded bytes alone gives a false positive.

## Tried and ruled out
The adapter test called the completion callback directly and passed. The browser received the correct cartridge and displayed the right confirmation. The program still received no event because its reply was routed inside a branch that admitted only device, camera and microphone messages.

## Watch out
Keep completion dispatch independent of device traffic and bound to the active run. Exercise another action after confirmation to prove the program resumed.

In the code: ui/js/wasbas/runtime/runner.js handles wb:download-result. internal/server/wasbas_pico8_browser_test.go exercises the parent dialog, guest acknowledgement and re-import.
