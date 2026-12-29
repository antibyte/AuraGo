---
title: Test StarTrader rendezvous against a steadily receding trader without an interrupting hail
author: Andreas
date: 2026-12-29
branch: main
id: l-bba6bab8
scope: repo
status: active
src: agent
touches:
  - assets/startrader/i18n/cs/d.json
  - assets/startrader/i18n/da/d.json
  - assets/startrader/i18n/de/d.json
  - assets/startrader/i18n/el/d.json
  - assets/startrader/i18n/en/d.json
  - assets/startrader/i18n/es/d.json
  - assets/startrader/i18n/fr/d.json
  - assets/startrader/i18n/hi/d.json
  - assets/startrader/i18n/it/d.json
  - assets/startrader/i18n/ja/d.json
---

## Decided

Test StarTrader ship approaches with a trader flying away at a steady speed and require the arrival event at a small relative speed. Keep the greeting out of this flight test so the simulation can finish the approach.

## Tried and ruled out

Refreshing only the coordinates left the pilot about 246 units behind a trader moving at 120 units per second. The stationary braking curve matched the trader's speed outside the 200-unit arrival range. A speed check alone could never close that gap. Including the target's velocity along the approach brought the ships within 185 units in the same scenario.

## Watch out

A trader greeting opened a conversation about five seconds into the fixture. The simulation correctly paused and the test looked like another navigation failure. Check for an open hail before tuning steering.

In the code:
- ui/js/desktop/apps/startrader/sim-flight.js uses the target velocity in steer and autopilot.
- scripts/test-startrader-sim.mjs sets flags.hailed.trader in sim.autopilot.match-ship-speed.
