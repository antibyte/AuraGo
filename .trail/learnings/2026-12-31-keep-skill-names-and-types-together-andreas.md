---
title: Keep skill names and types together in shortened tool results
author: Andreas
date: 2026-12-31
branch: main
cost: { minutes: 3, tokens: 4325 }
id: l-cc9ecdca
scope: repo
status: active
src: agent
touches:
  - internal/agent/agent_dispatch_comm.go
  - internal/agent/tool_output_vault_view.go
---

## Decided
In internal/agent/agent_dispatch_comm.go, an agent can see the right skill name and the wrong type when a long list is shortened. Keep the names grouped by type at the front of the visible result and put each complete manifest on one line. Add names only after the record passes Guardian.

## Tried and ruled out
Checking the complete dispatch result missed the problem. The model received a head and tail preview that omitted the type of the named skill and resumed in a different record. Retaining full schemas still matters for argument discovery.

## Watch out
Test the bounded view through fitOutputVaultReply in internal/agent/tool_output_vault_view.go with a long safe record and a withheld record. Check that the omission notice and the visible name and type survive. A kind alone grants no permission to execute a skill.
