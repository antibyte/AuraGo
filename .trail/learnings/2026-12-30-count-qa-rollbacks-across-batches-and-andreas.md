---
title: Count QA rollbacks across batches and identify the disk broker before reading web pins
author: Andreas
date: 2026-12-30
branch: main
id: l-c5d7142b
scope: repo
status: active
src: agent
touches:
  - internal/upkeep/cleanup.go
---

## Decided
In internal/upkeep, distinguish a Disk Service executable by both its canonical filename and its Go command path. Collect manual QA snapshots across date directories by pin mtime and base revision. A late copy of source-bundles changes the directory mtime.

## Tried and ruled out
The original aurago prefix scan passed the separate disk broker to PinFromBinary and aborted retention. A prefix exemption would also hide a misnamed core executable and could lose its resource set.

## Watch out
A successful updater preview alone does not cover QA deployments. They can replace the binary outside update.sh and leave independent pins in bin/qa* and verified staging directories. Run QA-only maintenance after readiness and check that all bundle heads are in HEAD before discarding a snapshot.
