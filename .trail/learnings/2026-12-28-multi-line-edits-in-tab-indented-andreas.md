---
title: Multi-line edits in tab-indented Go files need a placeholder script
author: Andreas
date: 2026-12-28
branch: main
id: l-58d79322
scope: repo
status: active
src: agent
touches:
  - documentation/audits/2026-12-28-tubewatch-audit.md
  - documentation/manuals/de/45-tubewatch.md
  - documentation/manuals/en/45-tubewatch.md
  - documentation/tubewatch.md
  - documentation/tubewatch/plans/2026-11-29-contract.md
  - internal/agent/tubewatch_tool.go
  - internal/server/AGENTS.md
  - internal/server/server.go
  - internal/server/tubewatch_etag_test.go
  - internal/server/tubewatch_handlers.go
---

## Decided
- For multi-line edits in this repo's Go files (tab indentation, LF), replace the block with a PowerShell script: read the file as text, write old and new block as single-quoted here-strings with `»` as a tab placeholder, verify the old block occurs exactly once, replace, and write UTF-8 without BOM.

## Tried and ruled out
- The editor's multi-line `edit` calls on tab-indented blocks: the match failed repeatedly on the indentation; single-line edits worked.

## Watch out
- `[System.IO.File]::WriteAllLines` writes CRLF; normalize to LF afterwards (`.gitattributes` sets `eol: lf`) and check with `gofmt -l` and `git diff --check`.

In the code: internal/tubewatch/*.go, internal/server/tubewatch_*.go
