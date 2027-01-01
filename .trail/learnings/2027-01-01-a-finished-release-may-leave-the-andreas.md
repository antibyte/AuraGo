---
title: "A finished release may leave the KiCad image job red, its package source drops old versions"
author: Andreas
date: 2027-01-01
branch: release-gates
id: l-c799725f
scope: repo
status: active
src: agent
touches:
  - internal/desktop/ziro_export.go
  - internal/server/desktop_store_ziro.go
  - scripts/test-kicad-export.py
  - ".github/workflows/docker-publish.yml"
  - licences/KICAD_EXPORT.md
---

## Decided
A release whose checks fail on one or two random browser tests gets only its failed jobs repeated, never a new push. A release run that is repeated keeps its commit, so main may move on meanwhile; a newly started one always takes the newest main and needs a full green check run for it.

The failed KiCad image job of v2026.12.31 was left red on purpose. The release uses an image that was already published for both architectures, the job would only have built the same one again.

## Tried and ruled out
Repeating the KiCad job: its package source keeps only the newest KiCad. 10.0.8 is gone there and on Launchpad (404), only 10.0.9 is offered. The same happens again with every KiCad release.

Resting 300 ms before a click on a moving button: enough here, not on the runners. Wait until the animations beside the canvas have ended, and check that the click reached the button.

## Watch out
In the code: moving to KiCad 10.0.9 changes the version, both package checksums and the image tag together (`deploy/docker/kicad-export/Dockerfile`, `export.py`, `ZiroExportImage` in `internal/desktop/ziro_export.go`, `internal/server/desktop_store_ziro.go`, `scripts/test-kicad-export.py`, `.github/workflows/docker-publish.yml`, the docs and `licences/KICAD_EXPORT.md`). The new image must be published before a release asks for it.

`TestDesktopInfraAccessibilityBrowser` hung once on GitHub after the narrow library opened without focus and was never reproduced. If it returns, look for a real focus loss first.
