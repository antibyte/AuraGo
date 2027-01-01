---
title: "Code Studio browser tests emulate a mouse, and data-changes reads reset before the reset is done"
author: Andreas
date: 2026-12-31
branch: release-gates-codestudio
id: l-9ab16ce0
scope: repo
status: active
src: agent
touches:
  - ui/code_studio_command_center_browser_test.go
  - ui/code_studio_ports_browser_test.go
  - ui/code_studio_text_lab_test.go
  - ui/desktop_code_studio_browser_test.go
  - ui/js/desktop/apps/code-studio/EDITOR.md
  - ui/js/desktop/apps/code-studio/drafts-store.js
  - ui/js/desktop/apps/code-studio/drafts.js
  - ui/js/desktop/apps/code-studio/tabs.js
  - ui/js/desktop/bundles/code-studio.bundle.js
  - ui/testdata/code-studio-changes-lab.js
---

## Decided
- `newCodeStudioBrowserOver` starts Chrome with `blink-settings` for a fine pointer that can hover. A runner without a mouse reports neither, and the page then behaves as on a touch screen (terminal link opens on a plain click, no drag in the tree, names in the narrow selection bar).
- A new draft of unsaved text names the copies it replaces (`replaces`), because a reload can come between writing the new copy and removing the old one.
- The tab strip fits itself one frame after its ResizeObserver, since its picker button takes room from the strip (ResizeObserver loop error).

## Watch out
- A "German keyboard" test must type a key first (`ß` on `Minus`); Windows hosts with a German layout hide this.
- The change card sets `data-changes="reset"` while the request still runs; the lab reports `resetting` then.
- Under load `ProjectIndex`, `RunLostAnswer` and `EditorFoundation` fail now and then, with and without these changes.
