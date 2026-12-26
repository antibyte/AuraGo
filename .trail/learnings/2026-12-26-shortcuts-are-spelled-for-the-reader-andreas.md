---
title: "Shortcuts are spelled for the reader in one place, and dialog tests run without the graphics card"
author: Andreas
date: 2026-12-26
branch: claude/jovial-bun-73eafc
cost: { minutes: 1, tokens: 3574 }
id: l-35dc9cc5
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/easydrag-actions.js
---

## Decided
- EasyDrag spells a shortcut for the reader in one shared function, so menus, tooltips and the shortcut dialog all say "Strg+D" in German. Reason: the spec asks for the same shortcut on every surface, but only the dialog was translated. In the code: `ED.actions.display` in `ui/js/desktop/apps/easydrag-actions.js`.
- A menu entry can carry the fixed spelling the desktop listens for and the translated one it draws. In the code: `shortcut` and `shortcutHint`.
- A browser test that waits for a dialog to close uses the shared browser start without the graphics card, because Chrome reports the closed dialog with the next drawn frame. In the code: `newSmokeBrowser`.

## Tried and ruled out
- Lowering the expected numbers of surfaces in the EasyDrag test: no surface had lost an action. The test could not match "Strg+D" with "Ctrl+D" and dropped those rows silently. It now names such a row.
- Blaming window occlusion, a tab in the background or the Windows animation setting for the late dialog: the first two changed nothing, and the third was active in the fast runs too. Without the graphics card the first frame came in 0 to 1 ms instead of after more than 1.5 s.

## Watch out
- Many browser tests still start their own Chrome with the graphics card. If one times out only on Windows and only on its first page, check the first animation frame before the product code.
