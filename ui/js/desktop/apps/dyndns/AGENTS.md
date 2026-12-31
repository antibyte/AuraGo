# AuraGo DynDNS

## Purpose

Register dynamic DNS names and update them with AuraGo or a router.

## Ownership

- Files in `ui/js/desktop/apps/`: `dyndns.js`. Styles in `ui/css/`: `desktop-app-dyndns.css`.
- Related guides: `internal/dyndns/AGENTS.md`, `cmd/aurago-dyndns/AGENTS.md`.

## Local Contracts

- `dyndns.js` contacts only the same-origin `/api/desktop/dyndns` endpoint. Keep the 16 locales, three-name limit, explicit publishing choice and typed release confirmation aligned with `internal/dyndns`.
- Offer a name check before asking for email, with a direct sign-in path for existing names. Discard results after edits. Keep the checked label in the open window through verification and prefill it for explicit reservation.
- Show the router password only in the live input property. No credentials in URLs, markup, persisted app state or thumbnails. Dispose timers, listeners and fetches with the window. Live policy changes must preserve unfinished input while blocking writes. The server owns automatic updates even after the window closes.

## Work Guidance

## Verification

- Test via the real Desktop loader, including a narrow window and both themes, with `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopDynDNS`.

## Child DOX Index

None.
