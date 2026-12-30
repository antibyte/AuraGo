---
title: Keep useful large Linux icons within the decode budget
author: Andreas
date: 2026-12-29
branch: main
cost: { minutes: 30, tokens: 210390 }
id: l-5ca10dce
scope: repo
status: active
replaces: l-f159f9ab
src: agent
touches:
  - internal/desktop/appearance_icons.go
  - internal/desktop/appearance_archive.go
---

## Decided

Import global PAX metadata as metadata only. Resolve relative artwork links within the archive. Keep device entries out. Reserve decoded pixels for coverage before considering extra large PNG variants. Restore index.theme directory order for lookup.

## Tried and ruled out

GitHub codeload archives include global PAX headers. Rejecting every non-file header excluded valid sets. Using MinSize to recognize large images also broke Paper, where 512px directories at scale 2 declare a minimum of 64. Dropping every later large bitmap lost the best 48px match in a set that listed 16px first.

## Watch out

In the code: internal/desktop/appearance_archive.go handles PAX. internal/desktop/appearance_icons.go uses Size times Scale to defer large bitmaps and bounds actual decoded pixels. Check TestDesktopAppearanceLargeBitmapOrder in both orders, TestDesktopAppearanceArchiveAliases and the pinned Paper download in an isolated registry.
