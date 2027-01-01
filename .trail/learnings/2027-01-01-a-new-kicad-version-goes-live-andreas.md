---
title: "A new KiCad version goes live in two steps, its package source drops old versions"
author: Andreas
date: 2027-01-01
branch: kicad-10.0.9
id: l-a2ecb70b
scope: repo
status: active
replaces: l-c799725f
src: agent
touches:
  - internal/desktop/ziro_export.go
  - internal/server/desktop_store_ziro.go
  - scripts/test-kicad-export.py
  - ".github/workflows/docker-publish.yml"
  - licences/KICAD_EXPORT.md
  - deploy/docker/kicad-export/Dockerfile
---

## Decided
A release whose checks fail on one or two random browser tests gets only its failed jobs repeated, never a new push. A release run that is repeated keeps its commit, so main may move on meanwhile; a newly started one always takes the newest main and needs a full green check run for it.

The KiCad image was moved from 10.0.8 to 10.0.9 on 2027-01-01, and the app now asks for it by tag and digest. A new KiCad version goes in this order: build inputs on a branch, test and publish from that branch, then switch the app to the published digest, then main. Main never asks for an image that does not exist yet.

## Tried and ruled out
Repeating a failed KiCad job: its package source keeps only the newest KiCad, the older one is gone there and on Launchpad (404). The job was red in the releases of 2026-12-14 and 2026-12-31 for this reason. Users were not affected, because the image they get had been published before.

Changing the image and the app in one step: the digest is only known after publication.

Resting 300 ms before a click on a moving button: enough here, not on the runners. Wait until the animations beside the canvas have ended, and check that the click reached the button.

## Watch out
The KiCad job turns red again with every new KiCad release, also during an AuraGo release. That alone does not break the release.

In the code: a move changes `deploy/docker/kicad-export/Dockerfile` (version and both package checksums), `export.py`, `scripts/test-kicad-export.py`, the tag in `.github/workflows/docker-publish.yml`, then `ZiroExportImage` and the probe in `internal/desktop/ziro_export.go` (and its test), `internal/server/desktop_store_ziro.go`, `documentation/store-agent-connections.md` and `licences/KICAD_EXPORT.md`. Start the build with `gh workflow run docker-publish.yml --ref <branch> -f image=kicad-export`, about 15 minutes. A release builds the same tag again with another digest; the pinned one stays valid as long as nobody deletes it from the registry.

`TestDesktopInfraAccessibilityBrowser` hung once on GitHub after the narrow library opened without focus and was never reproduced. If it returns, look for a real focus loss first.
