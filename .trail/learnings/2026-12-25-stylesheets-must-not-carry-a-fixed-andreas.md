---
title: Stylesheets must not carry a fixed version in picture addresses
author: Andreas
date: 2026-12-25
branch: theme-pictures
id: l-ca7f5ef8
scope: repo
status: active
src: agent
touches:
  - ui/AGENTS.md
  - ui/chat_regression_test.go
  - ui/css/chat-themes.css
  - ui/css/chat.bundle.css
  - internal/server/assets_handlers.go
  - ui/sw.js
---

## Decided
- Stylesheets name their pictures without `?v=`, because `versionedUIHandler` in `internal/server/assets_handlers.go`
  answers 409 to every `v` that is not the build version, and a stylesheet cannot know that version.
  `ui/css/chat-themes.css` had 19 fixed suffixes such as `?v=crt-1`: on a real server the Retro CRT panel lost its knobs,
  keys, meter and disk drive, and the still pictures of ThreeDee, Galaxy, Lollipop and Ocean were missing.
- `ui/sw.js` needs no suffix either, because its cache belongs to one server version and only stores good answers.
## Tried and ruled out
- Checking themes only with preview servers that read files from disk: they ignore the query, so every picture appeared there.
## Watch out
- Preview servers and test fixtures must reject a foreign `v` as the real server does.
- In the code: `TestStylesheetsNameExistingFilesWithoutVersion` in `ui/chat_regression_test.go`.
