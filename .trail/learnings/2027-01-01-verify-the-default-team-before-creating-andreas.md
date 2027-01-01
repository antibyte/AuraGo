---
title: Verify the default team before creating a deployment project
author: Andreas
date: 2027-01-01
branch: main
id: l-6fd42e2c
scope: repo
status: active
src: agent
touches:
  - ".github/workflows/security-gates.yml"
  - internal/agent/AGENTS.md
  - internal/agent/agent_dispatch_game_maker.go
  - internal/agent/game_maker_telemetry.go
  - internal/agent/tool_recovery_state.go
  - internal/agent/tool_recovery_state_test.go
  - internal/audit/ui_browser_ci_test.go
  - internal/office/AGENTS.md
  - internal/office/office.go
  - internal/office/workbook_editor.go
---

## Decided

Check where a new project will land before sending its creation request. Deployment authorization for a personal context cannot authorize the account's default team. Stop on unknown account information and have the operator choose a team explicitly.

## Tried and ruled out

A connection test succeeded and the deployment still failed because the provider selected a team. Validating only the returned owner did protect the upload, but the project had already been created. A failed operation can have a durable side effect. Query the particular project before considering a retry.

## Watch out

Keep the returned owner check as well. A default can change between the preflight and creation. Cover a default team, missing identity, a personal account and an explicit team in a synthetic provider fixture. Never replay a real deployment to prove the negative case.

In the code: internal/tools/homepage_deploy_vercel.go and TestHomepageVercelChecksDefaultTeamBeforeCreatingProject.
