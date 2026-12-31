# Linux (unkernel)

## Purpose

A real Linux that runs in the browser: a kernel compiled to WebAssembly with its own desktop.

## Ownership

- Files in `ui/js/desktop/apps/`: `unkernel.js`. Styles in `ui/css/`: `desktop-app-unkernel.css`.
- Related guides: `internal/unkernel/AGENTS.md`.

## Local Contracts

- `unkernel.js` (`window.UnkernelApp`, styles `css/desktop-app-unkernel.css`, prefix `uk-`) shows the vendored page `/unkernel/?worker=1` in an iframe with the allow list `display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth` and no `sandbox` attribute (the page needs its origin: service worker, OPFS, Web Locks). In the window the page is not cross-origin isolated and runs one CPU in a Web Worker.
- "Open in own tab" reserves a blank tab during the click and clears its opener. It checks the current network gate with a 2 s timeout, removes the iframe and waits up to 1 s for the disk lock before navigating. A blocked popup leaves the iframe running. An interrupted handoff restores the iframe if the window is still open. A successful handoff offers "Start here again".
- Before the iframe the window checks JSPI (`WebAssembly.Suspending`, `WebAssembly.promising`) and shows a hint instead; a held disk lock (`navigator.locks.query()`) adds a hint above the frame.
- The URLs are now `/unkernel/?worker=1` (window) and `/unkernel/` (tab). `pageUrl` adds `net=0` when `/api/unkernel/status` answers no network.
- The note shows `desktop.unkernel_window_note`, `desktop.unkernel_network_off` or `desktop.unkernel_network_login`.
- Keep the tab action outside the guest scroll area. Below the 716 px guest
  minimum, the two scroll buttons move just that area without replacing the
  iframe. Verify mobile layout and the compact app controls above with
  `TestDesktopCompactControlsBrowser`.
- A Reboot inside a page started with `net=0` saves `wisp=0` in `kw.settings` (the page reloads its bare URL). A start without the network sets `aurago.unkernel.net_off_v1`; the next start with the network runs `dropSavedNoNetwork`, which removes a saved `wisp=0` and that marker. It also runs once for Stage 1 leftovers (marker `aurago.unkernel.wisp_reset_v1`).
- The tab button waits for the initial network check and stays disabled during a handoff. Verify both gate transitions, blocked popups and the shared data disk with `TestDesktopUnkernelTabHandoffBrowser`.
- Gated by the desktop capability `unkernel`, skipped by session restore (`SESSION_SKIP_APP_IDS`), singleton window. Closing the window stops the Linux at once; users run `sync` first (`documentation/unkernel.md`).
- Agent access (patch 0005, `scripts/unkernel/patches/0005-aurago-agent.patch`): the page's bridge client talks to `/api/unkernel/bridge` (`hello`, `state`, `result`; it answers `request` and `cancel`). The *AuraGo agent* window (`openAgentWindow(focus)`) opens without focus at the first agent request after each page start and lists every request with its state and output. The applet item `unkernel.applet_item` holds the *Agent may control* switch, saved per browser and on by default; switched off, requests are refused at once. At most 4 agent requests run at once (`MAX_RUNNING`).
- Locale area `ui/lang/unkernel/` (16 locales, keys `unkernel.<key>`, served as the i18n section `unkernel`). Config UI toggle: `unkernel.agent_access`.

## Work Guidance

## Verification

- Test hook: `KW.aurago` (set by the patch) for `TestDesktopUnkernelAgentBridgeBrowser` in `ui/desktop_unkernel_agent_browser_test.go`.
- Tests: `ui/desktop_unkernel_registration_test.go`, `internal/desktop/unkernel_app_test.go`, browser `ui/desktop_unkernel_browser_test.go`, agent browser `ui/desktop_unkernel_agent_browser_test.go`.

## Child DOX Index

None.
