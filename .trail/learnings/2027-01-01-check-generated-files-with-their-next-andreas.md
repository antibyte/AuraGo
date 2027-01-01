---
title: Check generated files with their next consumer before declaring success
author: Andreas
date: 2027-01-01
branch: main
cost: { minutes: 4, tokens: 21942 }
id: l-d1224dec
scope: repo
status: active
src: agent
touches:
  - internal/agent/AGENTS.md
  - internal/agent/context_compression.go
  - internal/agent/context_compression_test.go
  - internal/server/AGENTS.md
  - internal/server/chat_errors.go
  - internal/server/chat_errors_test.go
  - internal/tools/AGENTS.md
  - internal/tools/sandbox_launcher_security_test.py
  - internal/tools/sandbox_mcp_launch.py
  - ui/lang/backend/cs.json
---

## Decided

Test the next consumer with the producer's actual return value. A generated PDF or image can be on disk, visible in the gallery and still unusable in the next tool. Pass a verified snapshot for specific read operations and keep output resolution in the caller's workspace. Check an actual static asset before publishing a plain site.

## Tried and ruled out

Both the returned local path and the web path failed on the same workspace boundary. Retrying under a different model would not grant access. Expanding general file permissions would expose unrelated application state. A successful plain HTML build also said nothing about the presence of the referenced picture. Framework builds and provider snapshots have different lifetimes from editable HTML.

## Watch out

Compare the registered source, live path, file identity and hash before parsing. A correct-looking file name alone is not a handoff. Preserve files already in a user's editable project. After publication check the served image bytes as well as the HTML.

In the code: internal/tools/generated_input.go, internal/tools/homepage_deploy.go and internal/agent/dispatch_filesystem.go. TestGeneratedInputHandoffs and TestHomepagePlainHTMLBundlesOnlyMissingGeneratedImages exercise these boundaries.
