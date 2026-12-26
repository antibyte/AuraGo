---
title: "Module scripts of desktop apps stay external files, and with the login off a ticket earns them the CORS header"
author: Andreas
date: 2026-12-24
branch: claude/hungry-poincare-ba72f1
cost: { minutes: 27, tokens: 616425 }
id: l-fdc3e156
scope: repo
status: active
src: agent
touches:
  - internal/server/AGENTS.md
  - internal/server/desktop_app_module_browser_test.go
  - internal/server/desktop_app_module_scripts_test.go
  - internal/server/desktop_app_ticket.go
  - internal/server/desktop_handlers_misc.go
  - internal/server/server_routes_ui.go
  - internal/server/desktop_app_ticket_test.go
---

## Decided
Scripts of generated desktop apps are inlined into the page, but tags with type="module", defer, async or nomodule stay external when the frame can load the file through its ticket. Inline scripts ignore those attributes, and a module resolves its imports against its own address.

With the login off, published app pages now get a ticket too. It has its own per-process key, only earns the CORS header and is worthless once the login is on. The session secret is no option as a key: a fresh installation with the login off has none.

## Tried and ruled out
- A CORS header on all app files while the login is off: any website the user visits could then read them. Answering only to origin "null" is no better, because any site can create a sandboxed frame.
- Inlining the module with its type kept: imports then resolve against the page, and with the login off they still lack the CORS header. It remains only as the fallback without a ticket.

## Watch out
- Never add a version suffix to the address of a module script. A module is identified by its full address, so an import of the entry file would run the app twice.
- With the login off, a page must not mint camera tickets: they are signed with the session secret and would still count after the login is turned on.
- Bundled apps have no published manifest, so their defer scripts have to stay inlined.

In the code: `desktopScriptLoading`, `issueDesktopOpenTicket` and `desktopAppTicketAccess` in `internal/server/desktop_app_ticket.go`, `inlineDesktopAppSiblingScripts` and `desktopAppResourceAttrPattern` in `internal/server/server_routes_ui.go`; tests `TestDesktopAppModuleScriptsLoadTheirOwnFiles` and, with AURAGO_RUN_BROWSER_SMOKE=1, `TestDesktopAppModuleScriptsBrowser`.
