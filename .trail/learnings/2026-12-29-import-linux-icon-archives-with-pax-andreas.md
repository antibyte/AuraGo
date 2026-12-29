---
title: Import Linux icon archives with PAX headers and scaled bitmaps
author: Andreas
date: 2026-12-29
branch: main
id: l-f159f9ab
scope: repo
status: active
src: agent
---

## Decided

Skip global PAX metadata in `themeArchive.readTar`. Resolve relative aliases only inside the archive and keep rejecting device entries.

## Tried and ruled out

Rejecting every non-file header broke genuine GitHub codeload archives. Using `MinSize` to skip oversized bitmaps still exceeded the pixel budget on Paper, which declares a minimum of 64 for some 512-pixel directories at scale 2.

## Watch out

Use declared `Size` times `Scale` for the large bitmap cutoff. Verify the pinned archive in an isolated registry as well as running `TestDesktopAppearanceArchiveAliases`.
