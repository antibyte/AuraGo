---
title: A later CYD layout save can look like a replacement publication
author: Andreas
date: 2026-12-23
branch: main
cost: { minutes: 21, tokens: 33694 }
id: l-b304d058
scope: repo
status: active
src: agent
touches:
  - internal/cydcreator/staging_publish.go
  - internal/cydcreator/storage.go
  - internal/cydcreator/staging_test.go
  - internal/cydcreator/jobs_recover_test.go
  - internal/server/wasbas_generate.go
  - internal/server/wasbas_generate_browser_test.go
  - ui/js/desktop/apps/wasbas/wasbas-agent.js
---

## Decided
Before cleaning up an old CYD publication, compare the current swap marker with the marker from before that publication. Keep the backup for review when the ordering cannot be established. A bare legacy receipt with no backup or stage can be removed once a later version and another swap are present.
When a program generator reports a gateway failure, correlate the model response with the outer request. Classify the completion inside the server because a successful HTTP response may contain an incomplete program.

## Tried and ruled out
A larger version and a different nonempty marker look sufficient, but after a failed swap ordinary saves can advance the version while retaining a marker from an even older swap. Treating that as a newer publication could delete the only good backup.
The original and a repeat each had a successful upstream response immediately before the IDE request failed. The connection message alone led to the wrong diagnosis. Response size suggested a cutoff but could not establish the finish reason. An isolated length-limited reply reproduced the same error path, even with text that happened to compile.

## Watch out
Do not replay an old job's post-commit actions on the current tree. The newer project's draft and conversations can belong to a different job. Flush rollback renames before flushing receipt deletion.

In the code: internal/cydcreator/staging_publish.go (recoverReceipt), internal/cydcreator/storage.go (projectRow.PublishReceipt). TestRecoveryDistinguishesLaterSavesFromLaterSwaps and TestRestartDropsSupersededPublicationReceipt cover the two histories.
Do not feed partial programs back into correction prompts. Share the correction budget with compiler repair so the number of billable attempts remains bounded. Preserve the description on failure and test another submit in the same dialog.

In the code: internal/server/wasbas_generate.go handles POST /api/wasbas/generate. TestWasBasGenerateOutputLimit and TestWasBasGenerateLimitBrowser exercise the cutoff, correction and next submission.
