---
title: "EasyDrag explains a blocked saved run by itself, and arrows on buttons let clicks through"
author: Andreas
date: 2026-12-23
branch: main
cost: { minutes: 30, tokens: 361932 }
id: l-66e4514c
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/easydrag-results.js
  - ui/css/desktop-app-easydrag.css
  - ui/desktop_easydrag_durable_browser_test.go
  - internal/flows/durable_process_fault_test.go
---

## Decided
- The EasyDrag result panel opens by itself for a saved run whose checkpoint is blocked, also when that run has already ended. Reason: such a run still offers Stop, and with a closed panel nothing on screen said why.
- A decorative arrow drawn with `::after` in the middle of a button gets `pointer-events: none`. Reason: Chrome's `DOM.getNodeForLocation` answers with the pseudo element, so rod does not count it as part of the button and the browser test reports "stayed unclickable".
- Tests that end a durable run and press "Reload" do both in one step, because the five-second status poll removes the button as soon as the run is final.

In the code: `render()` in `ui/js/desktop/apps/easydrag-results.js` (`blocked`), `.ed-stop-slot.has-result-beside > .ed-dock-result::after` in `ui/css/desktop-app-easydrag.css`, `endAndCheck` in `ui/desktop_easydrag_durable_browser_test.go`.

## Tried and ruled out
- Blaming machine load for the durable browser tests: they failed alone too. One cause was the arrow, the other the closed panel.
- Assuming the closing stop dialog covered the button: waiting longer did not help, because the panel had no size at all.

## Watch out
- `TestDurableRunnerCrashAfterActiveCheckpoint` in `internal/flows` fails now and then under load, also without the EasyDrag overhaul (2 of 30 runs, six at once). Its fake clock moves 1 s every 20 ms against a run limit of 120 s, so a slow restart hits `FLOW_RUN_TIMEOUT`.
