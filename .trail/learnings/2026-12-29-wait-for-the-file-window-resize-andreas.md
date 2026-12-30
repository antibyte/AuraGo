---
title: Wait for the file window resize before testing menu geometry
author: Andreas
date: 2026-12-29
branch: audit/browser-20261227
id: l-6d40ed40
scope: repo
status: active
src: agent
touches:
  - ui/AGENTS.md
  - ui/js/desktop/bundles/main.bundle.js
  - ui/js/desktop/core/menus-and-routing.js
  - ui/testdata/aurora-fixture.js
  - ui/js/desktop/file-manager/actions-input.js
---

## Decided
After narrowing a file window, let the app handle its resize before installing an artificial menu for a geometry test. Check the owning menu bar and the open state together. On a rebuild, clear only the old owner's open state and return focus to the matching trigger if the old menu contained keyboard focus.

## Tried and ruled out
Waiting two frames after a click was too late. In a Chromium run a change from 1118 to 388 pixels caused the file manager to replace the entire menu once its split action changed availability. The original trigger disappeared but the old menu ID survived. The next hover could then open an unrelated menu. Waiting for layout alone fixed the fixture race but a deliberate menu rebuild still reproduced the stale state.

## Watch out
An empty app menu list still gets the automatic Window menu. Test that the removed trigger is gone and hovering Window leaves it closed. A second window updating in the background must leave the active window alone.

In the code:
ui/js/desktop/file-manager/actions-input.js syncSplitViewport
ui/js/desktop/core/menus-and-routing.js renderWindowMenus
ui/testdata/aurora-fixture.js fixtureCheckWindowPopover
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopAuroraBrowser$'
