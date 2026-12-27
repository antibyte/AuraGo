---
title: Verify outgoing commits through the same Git wrapper as Code Studio
author: Andreas
date: 2026-12-27
branch: main
id: l-a6cb19b4
scope: repo
status: active
src: agent
touches:
  - documentation/manuals/de/50-code-studio.md
  - documentation/manuals/en/50-code-studio.md
  - internal/codehistory/AGENTS.md
  - internal/codehistory/checkpoints_test.go
  - internal/codehistory/versions.go
  - internal/server/AGENTS.md
  - internal/server/code_studio_ai_ignored_test.go
  - internal/server/code_studio_git_integration_test.go
  - internal/server/code_studio_git_resolve_test.go
  - internal/server/code_studio_git_search.go
---

## Decided
Confirm outgoing Git previews through the guarded command path with a real local tracking branch. Query the reviewed tip and exclude the full remote tracking ref. A slice of the recent log can include commits already upstream after a merge.

## Tried and ruled out
A raw Git command accepted the upstream shorthand. With the Git for Windows shell in the integration fixture the same argument reached Git without the braces, so tracking reported one ahead but the preview was empty. A mocked HTTP response had hidden this difference.

## Watch out
Do not relax the repository or environment guards to make a preview work. A branch tracking another local branch has no remote push target.

In the code: internal/server/code_studio_handlers.go, TestCodeStudioGitSyncAndStashRoundTrip in internal/server/code_studio_git_integration_test.go.
