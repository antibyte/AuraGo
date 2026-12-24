---
title: "Code Studio tests must not reach the Docker Engine, and surviving processes stay listed"
author: Andreas
date: 2026-12-24
branch: csd-Y
id: l-e587d3ba
scope: repo
status: active
src: agent
touches:
  - internal/server/code_studio_handlers_test.go
  - internal/server/code_studio_runs_leftovers.go
  - internal/server/code_studio_process_scripts.go
---

## Decided
Every Code Studio test server gets `docker.host = noDockerEngine`, an address where no engine is. `getDesktopService` makes a new desktop service when a setting changes, and that one has the real `codeStudioDockerAdapter` instead of the fake of the test. An empty host is then the engine of the developer's computer.

A group of processes leaves the list of unfinished runs only when the end script counts zero. Known survivors are tried again in the background, because KILL has already failed for them and another try takes seconds that no start should wait for.

## Tried and ruled out
Relying on the fake alone. A run of the settings tests on the old code pulled the published Code Studio image and started a real container named `aurago-code-studio`, mounted on a temp folder. `startContainerLocked` finds its container by that name and removes one with another mount, so the container of the user would have been replaced.

Taking the end script's count for the end of the story: what root started with sudo, or what waits for a dead network share, survives KILL. The run looked finished while its port was still taken.

## Watch out
To show that a test fails on old code with `go test -overlay`, run it where no Docker socket exists, for example in WSL or in a container without network. The old code may do exactly what the new test forbids.
