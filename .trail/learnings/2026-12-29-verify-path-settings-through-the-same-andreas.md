---
title: Verify path settings through the same reload that starts the service
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-7f1617d7
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - internal/config/config.go
  - internal/config/config_types.go
  - internal/config/indexing_media_optin_test.go
  - internal/server/AGENTS.md
  - internal/server/config_handlers_main.go
  - internal/server/config_list_patch.go
  - internal/server/config_restart_reasons_test.go
---

## Decided
Keep legacy directory shorthand decoding on the indexing item type. Exercise a config PUT with a real, temporary share manager, a readable empty folder and both backends disabled. Check the manager, published snapshot and fresh load after adding the folder and again after clearing the list.

## Tried and ruled out
A successful HTTP response and a byte comparison of the saved settings both missed a load failure. The YAML on disk was valid. A generic preprocessor running only during startup and hot reload changed every path item into a mapping. The server would recommend restarting into a file that failed to load.

## Watch out
A test that only supplies a relative path can pass for the wrong reason. Use an absolute slash-separated path on Windows too. Distinguish an empty array from null. The previous wildcard also accepted two-character prefixes in indexing directories.

In the code: internal/config/config_types.go, internal/server/config_handlers_main.go, internal/server/config_restart_reasons_test.go. Run go test ./internal/config ./internal/server -run 'Test(LoadKeepsIndexingDirectoryShorthandLocal|HandleUpdateConfigHotReloadsNetworkShareRoots|HandleUpdateConfigRejectsInvalidNetworkSharePolicyBeforeWriting)'.
