---
title: Include empty folders in archive manifests
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
cost: { minutes: 3, tokens: 110309 }
id: l-d22b1898
scope: repo
status: active
src: agent
touches:
  - internal/desktop/archive_write.go
---

## Decided

Write explicit directory members in ZIP and TAR because a file-only list loses empty folders. Count every member against the entry limit and compare source names before adding the directory slash.

## Tried and ruled out

A preview with a simulated directory and a successful extraction from a third-party archive missed this bug. The writer had already removed the folders. A full ZIP boundary test also hit a fixture file-size limit first.

## Watch out

Round-trip a selected empty folder alongside a directory containing a nested empty folder and a file. Check the listing and the extracted paths. A compressed TAR can exercise the exact entry count without hitting the test service output limit.

In the code: internal/desktop/archive_write.go and TestArchivePreservesEmptyFolders.
