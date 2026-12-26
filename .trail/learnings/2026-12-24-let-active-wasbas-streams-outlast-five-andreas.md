---
title: Let active WasBas streams outlast five minutes without exposing model reasoning
author: Andreas
date: 2026-12-24
branch: main
id: l-04a62bc0
scope: repo
status: active
src: agent
---

## Decided
In WasBas, treat the start of an HTTP stream and the first visible BASIC statement as separate events. Signal measured model output without its contents, budget each call by throughput and keep a hard overall deadline. Use the same build reserve as Game Maker for wide contexts.

## Tried and ruled out
Two requests with the same model on the test host opened upstream in under five seconds and returned a timeout after 300.024 and 300.025 seconds. They never reached a second model call. Increasing only the output reserve would leave that five-minute deadline in place. A timer alone would look busy even on a silent stream.

## Watch out
Keep the fake clock around the model call only. Compiling inside the test clock creates a process-wide slot notification channel in the test bubble. The next unrelated compile closes it from outside and crashes the test binary. Test real compilation and the preview separately with the browser.

In the code: internal/server/wasbas_generate.go and internal/server/wasbas_generate_test.go. Check TestWasBasGenerateStreamDeadline followed by TestWasBasGenerateModelSelection and TestWasBasGenerateBrowser.
