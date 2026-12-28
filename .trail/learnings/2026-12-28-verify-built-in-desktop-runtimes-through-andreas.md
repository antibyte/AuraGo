---
title: Verify built-in desktop runtimes through authenticated pages because static servers hide missing access
author: Andreas
date: 2026-12-28
branch: audit/browser-20261227
id: l-4585a683
scope: repo
status: active
src: agent
touches:
  - internal/server/AGENTS.md
  - internal/server/findit_browser_test.go
  - ui/AGENTS.md
  - ui/cfg/dograh.js
  - ui/cfg/manifest.js
  - ui/cfg/manus.js
  - ui/config_manus_findings_test.go
  - ui/js/config/feedback.js
  - ui/lang/config/common/cs.json
  - ui/lang/config/common/da.json
---

## Decided
Exercise a built-in desktop app through the authenticated file handler when testing lazy code. Ship essential runtimes inside the built-in page when they cannot use a second authenticated request.

## Tried and ruled out
NASSCAD could subtract solids on a static server and the Manifold script matched its packaged checksum on the test host. The same cube and sphere failed inside the signed desktop. The browser reported a missing script, but one unauthorized request explained why a present file looked absent. The independent handler test reproduced exactly one sibling request before the fix.

## Watch out
Do not generalize a generated app's manifest-scoped sibling access to built-ins or relax the opaque sandbox. Check the browser loads no neighboring script and produces a real solid with the native engine unavailable. A failed operation must preserve Undo history.

In the code: internal/server/desktop_nasscad_csg_browser_test.go, TestDesktopNasscadAuthenticatedCSGBrowser, internal/server/desktop_app_ticket.go, internal/desktop/bundled_apps_nasscad.go.
