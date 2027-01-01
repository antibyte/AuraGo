---
title: Compiled skills have no source file for the script runner
author: Andreas
date: 2026-12-31
branch: main
cost: { minutes: 27, tokens: 528819 }
id: l-f49803b7
scope: repo
status: active
src: agent
---

## Decided
Validate compiled skills at the agent dispatch boundary. A clean and enabled built-in can have no script at all. The execution listing must give the same answer as dispatch or a cautious model will never even try it.

## Tried and ruled out
A successful standalone PDF read and a failing agent request with the very same document isolated the registry lookup. General exemptions for the built-in type would also accept shipped Python files when their source has changed. A blanket rescan cannot fix a marker that designates no file.

## Watch out
Do not use the script runner for a compiled handler or reinterpret a saved security decision during sync. Integration-specific permissions are independent of this gate.

In the code: internal/tools/skill_manager.go CheckSkillDispatch and GetExecutableSkillByName, internal/agent/agent_dispatch_comm.go execute_skill. TestExecuteSkillManagedPDFBuiltin uses the shipped manifest and a real generated document with a new registry.
