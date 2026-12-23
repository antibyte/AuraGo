---
title: "Browser tests must pass on GitHub's machine without a graphics card, mouse or sound"
author: Andreas
date: 2026-12-23
branch: fix-github-gates
id: l-6f11806b
scope: repo
status: active
src: agent
touches:
  - ui/destructive_flow_browser_test.go
  - ui/chat_threedee_browser_test.go
  - ui/desktop_sip_phone_browser_test.go
  - ui/desktop_quick_connect_files_test.go
  - ui/js/desktop/apps/easydrag-editor.js
  - ui/css/desktop-app-easydrag.css
---

## Decided
- Browser tests must pass on GitHub's machine, which has no GPU, no mouse, no sound device and a 12-hour clock. Reason: a rod `Must*` call that panics there stops its whole test group and hides every later failure.
- Chrome starts with `--enable-unsafe-swiftshader`, because Chrome 159 no longer falls back to software WebGL by itself. In the code: `newSmokeBrowserWith` in the shared browser launcher of `ui/*_browser_test.go`.
- A test that collects `console.warn` skips the message about `KHR_parallel_shader_compile`. Software WebGL does not have that extension; three.js reports it and polls instead. In the code: `TestThreeDeeCombatBrowserSmoke` in `ui/chat_threedee_browser_test.go`.
- The EasyDrag run view decides with `canvas.hand()` whether the user moved the canvas, not by comparing `ed.view`. Reason: the closing palette resizes the canvas and `ensureSelected` then shifts the view by itself, so the failed step stayed off centre in one of four openings. In the code: `enterRunView` in `ui/js/desktop/apps/easydrag-editor.js`.

## Tried and ruled out
- Setting the hover and pointer type with `blink-settings` on the first `about:blank` tab: it only takes effect on a page loaded from an address, so `newSIPPhonePage` in `ui/desktop_sip_phone_browser_test.go` opens a `data:` page first.
- Testing an upload that is cancelled halfway with a 20 MB file alone: Linux socket buffers can take the whole file. The fixture in `ui/desktop_quick_connect_files_test.go` waits for the aborted request instead.
- Blaming the EasyDrag overhaul for the slow canvas with 500 steps: the state before it takes just as long under the same load (67 s and 72 s without a GPU, 6 s on GitHub).

## Watch out
- Muted text on a tinted row falls below 4.5:1 in several themes. `TestEasyDragLabBrowser` measures it; give name and time of a marked row the normal text colour (`ui/css/desktop-app-easydrag.css`).
