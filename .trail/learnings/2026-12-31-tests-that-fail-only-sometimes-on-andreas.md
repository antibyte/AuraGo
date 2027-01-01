---
title: "Tests that fail only sometimes on GitHub usually act before the page is ready, so measure the moment instead of raising limits"
author: Andreas
date: 2026-12-31
branch: release-gates
id: l-ad96d568
scope: repo
status: active
src: agent
touches:
  - ui/css/desktop-app-mailer-list.css
  - scripts/test-mailer-browser.mjs
  - ui/desktop_camera_handoff_browser_test.go
  - internal/server/desktop_dyndns_client.go
---

## Decided
A check that failed at random before the release was traced to the exact moment it went wrong and then made to wait for the state it needs. Repeating the part six times in parallel on a desktop PC reproduced the mail list failure in about half of the runs. After the change it passed 39 times in a row.

A one-time code is masked in output only while its request runs. Masking it for good hid the same digits everywhere for the rest of the process.

## Tried and ruled out
Running the failed job again without looking: the mail list check would have failed again about every second time, and each complete gate run takes an hour.
Blaming the app for the jump in the mail list: a trace of every scroll change showed that the background reload kept its place. The rows changed height before it.

## Watch out
Rows that were never on screen have an estimated height until their first frame. A script that scrolls in the same frame remembers a place that moves by itself.
The camera shows its live view before the shutter unlocks. A click on the locked shutter does nothing and reports nothing.
A server test can fail only in the complete run, because masked values are shared by the whole test process. The shards that split the package stay green.

In the code: `content-visibility` with `contain-intrinsic-size` in `ui/css/desktop-app-mailer-list.css`, the list part of `scripts/test-mailer-browser.mjs`, `clickShutter` in `ui/desktop_camera_handoff_browser_test.go`, `RegisterScopedSensitiveExact` in `internal/server/desktop_dyndns_client.go`.
