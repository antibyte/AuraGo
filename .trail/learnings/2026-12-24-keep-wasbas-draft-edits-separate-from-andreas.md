---
title: Keep WasBas draft edits separate from native workspace tool calls
author: Andreas
date: 2026-12-24
branch: main
id: l-e86ebb76
scope: repo
status: active
src: agent
touches:
  - internal/server/wasbas_generate.go
  - internal/server/wasbas_generate_browser_test.go
  - ui/js/desktop/apps/wasbas/wasbas-agent.js
---

## Decided

Keep WasBas draft edits in a local typed JSON batch on the text stream. Reuse the file editor's in-memory transforms, without opening a native tool session. Bind GUI and catalog choices again at submission. Use compiler calls reached from the entry to distinguish a working form loop and a matching asset loader from text in a comment or an unused procedure.

## Tried and ruled out

A batch carrying the generic operation field was classified as a leaked native tool call by the minimal loop and returned incomplete before the draft parser ran. A dedicated op field avoids that ambiguity. Relaxing the common tool boundary would affect every other minimal-loop caller. Native filesystem dispatch would also give a new-program request access outside the draft.

## Watch out

In the code: internal/server/wasbas_generate_files.go defines the draft protocol. Keep generic tool detection in internal/agent/minimal_loop.go intact. Test the actual minimal loop with TestWasBasGenerateFileTools and both options through TestWasBasGenerateChoicesBrowser. A test of the JSON decoder alone cannot catch an upstream rejection.
