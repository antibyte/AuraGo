---
title: Exercise delayed file rows across panes and windows before trusting focus tests
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-9184a615
scope: repo
status: active
src: agent
touches:
  - ui/AGENTS.md
  - ui/desktop_file_manager_targeted_browser_test.go
  - ui/desktop_file_manager_test.go
  - ui/js/desktop/apps/AGENTS.md
  - ui/js/desktop/bundles/file-manager.bundle.js
  - ui/js/desktop/file-manager/actions-input.js
  - ui/js/desktop/file-manager/actions-operations.js
  - ui/js/desktop/file-manager/core-render-components.js
  - ui/js/desktop/file-manager/core-render.js
  - ui/js/desktop/file-manager/storage.js
---

## Decided
Test file list changes with two windows, two folders above the batching threshold and a late row with the same relative path on each side. Move focus to the other window while a row enters rename mode.

## Tried and ruled out
A small split folder looked correct. Increasing only the active folder size hid a mix-up between the active file list and the first visible batch container. Rendering the right HTML still left a delayed rename bound to the wrong window when keyboard focus had changed before listeners were attached.

## Watch out
A background pane supplies data for rendering. The real owning window supplies listeners. Exercise both cases independently. Do not steal focus if the operator moved elsewhere while a row was loading.

In the code: ui/js/desktop/file-manager/core-render.js, ui/js/desktop/file-manager/actions-input.js and TestFileManagerSplitIncrementalRenderingBrowser in ui/desktop_file_manager_targeted_browser_test.go.
