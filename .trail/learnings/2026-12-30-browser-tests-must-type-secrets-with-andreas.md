---
title: "Browser tests must type secrets with real keys, and a same-address navigation is no reload"
author: Andreas
date: 2026-12-30
branch: fix/gallery-open-and-stale-tests
id: l-5edaea04
scope: repo
status: active
src: agent
touches:
  - ui/config_mqtt_test.go
  - ui/galaxa_arcade_browser_test.go
  - ui/js/desktop/apps/AGENTS.md
  - ui/js/desktop/apps/gallery-library.js
  - ui/js/desktop/apps/gallery.js
  - ui/js/config/state.js
---

## Decided
- Config browser tests enter passwords with `page.Keyboard.MustType` per key. The settings page discards secret input that did not follow a trusted gesture (`ui/js/config/state.js`), on purpose.
- To check saved values after a reload, set a marker on `window`, call `MustReload` and wait until the marker is gone.
- Galaxa tests click the title canvas through `galaxaClickCanvas`, because the native mode button covers the middle.
## Tried and ruled out
- `Element.Input` (CDP `insertText`): it sends no key press, so the guard clears the field as well.
- `MustNavigate` to the current address with a `#` part: the browser stays on the same document, so the check reads the old page.
## Watch out
- After real key presses Chrome shows the leave prompt for an unsaved draft. `page.MustClose` then waits forever. Remove the `beforeunload` listener first.
- When a helper moves out of a desktop app file, search the old file for shorthand properties (`kindLabel,`). They fail only on the click that runs them.
