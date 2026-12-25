---
title: "Each start of a program in Code Studio has its own name, because the browser can send it several times"
author: Andreas
date: 2026-12-25
branch: csd-SR
id: l-896bf78c
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/code-studio/lost-answer.js
  - ui/js/desktop/apps/code-studio/run-target-model.js
  - ui/js/desktop/apps/code-studio/test-notices.js
  - ui/js/desktop/apps/code-studio/port-preview.js
  - ui/js/desktop/apps/code-studio/status-fit.js
---

## Decided
- A start and a clone in Code Studio carry a random name (`request`), and the page looks into the list of runs before it says that a start has failed. Chrome sends one POST four or five times when a kept connection breaks, without telling the page, so one press of F5 could start several programs.
- What Stop, Restart and Shift+F5 mean is decided in one place, from the same data as the name in the title bar. Every earlier fault came from two parts choosing a run by two rules.
- A test run is green only when its tool ended without a failure. The list of tests alone is not enough: a TestMain or a coverage limit fails after the last green test.
- A page in the preview that sends thousands of messages in a second is taken away. Ignoring its messages was not enough, the browser delivers them all the same.

## Tried and ruled out
- "One line of 50 MB freezes the terminal": measured three times on a settled page, no frame above 90 ms. The long frame belongs to the first seconds of a freshly started browser and appears with a silent program too.
- A sentence for a quiet start in the line above the output: it is cut on a phone. It lies on the empty screen instead, below the first row, because the folded dock of the desktop covers the lower edge.

## Watch out
- A mouse controlled from outside (CDP) goes straight into a frame without telling the desktop. The keyboard guard then takes the page away, and a scene seems to get "no answer". Tests tell the desktop with `lab.mouse()`.
- An observer of a drawn part needs `registerDisposer`. The test with two windows finds it, the tests of the part do not.
- The server does not know `request` yet. Two browser tabs that press F5 within one round trip can still start two programs.

In the code: `lost-answer.js`, `run-target-model.js`, `test-notices.js`, `port-preview.js` (`PORT_FLOOD`), `status-fit.js`, `RUNS.md`.
