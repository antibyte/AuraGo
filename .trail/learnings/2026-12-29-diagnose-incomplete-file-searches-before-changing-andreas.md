---
title: Diagnose incomplete file searches before changing workspace access
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-dd61b2bb
scope: repo
status: active
src: agent
---

## Decided
Distinguish AuraGo session scope from an unreadable child of a readable workspace. A local search may keep matches only when the caller can label partial coverage and disable bulk edits. For SSH, an error after matched records proves incompleteness but does not identify a permission problem.

## Tried and ruled out
A fixture reproducing a missing desktop scope passed while a fresh desktop still failed. Checking whether the workspace account could actually read descendants explained why retrying a permitted root did nothing. Changing ownership would hide the failure and change unrelated access. Treating every nonzero grep status alike also loses the distinction between an empty answer and an incomplete one.

## Watch out
A late failure can expose an earlier match through a combined diagnostic stream. Keep bounded result records separate from failures. Test with limits and dismissed rows so a hidden match never becomes a claim that nothing was found.

In the code: internal/server/code_studio_handlers.go, internal/server/code_studio_paths.go and internal/server/code_studio_ssh_backend.go. Verify TestCodeStudioRootedPaths, TestCodeStudioSSHBackendExecGitSearch and TestCodeStudioSearchAndGitBrowser.
