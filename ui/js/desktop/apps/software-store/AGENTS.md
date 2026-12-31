# Software Store

## Purpose

Install allowlisted Docker web apps on the virtual desktop and open them in windows.

## Ownership

- Files in `ui/js/desktop/apps/`: `software-store.js`, `store-terminal-preview.js`, `quickconnect-launchpad-chat.js`. Styles in `ui/css/`: `desktop-app-software-store.css`.
- Related guides: `internal/desktopstore/AGENTS.md`, `internal/storeapps/AGENTS.md`.
- `quickconnect-launchpad-chat.js` also holds the store and generated-app host. Store terminal-preview load
  failures use `desktop.store_terminal_load_failed`. Generated-app
  host empty-state, store container-app frame errors, start toasts,
  and external-open notifications use `desktop.load_failed`. Bundled
  in the main shell.

## Local Contracts

### Store app setup

- Agent connection dialogs share the Store integration endpoints. Show masked
  credential presence, connection state, explicit per-app grants and manual-binding
  conflicts. Use `AuraSecretInput` for editable Store passwords and API keys,
  including Beszel, PrintGuard and God’s Eye. Autofill cannot replace a saved
  value or mark the form dirty. Tests use saved settings only. Closing clears credentials and
  aborts requests. Preserve focus trapping and all sixteen `desktop.store.ig_*`
  translations. Distinguish an independently configured target from an explicit
  probe failure or unreadable status. Keep catalog reload distinct from package
  updates and include the app name in each update action. Explain the first
  owner's role for n8n and ByteStash without creating or claiming accounts.
  Verify `TestDesktopStoreConnectionStatesBrowser`, the Store disposal browser
  test and connection tests.
- Store Open WebUI connection settings expose the internal relay port and a
  write-only administrator token. Saving adds its provider; testing is read-only.
  Keep existing providers/chats and show saved-only test feedback in all locales.
- PrintGuard setup in `software-store.js` uses its admin config/test endpoints,
  CPU-first install, defined acceleration/network choices and explicit off/read/
  control grants. Never prefill tokens or test unsaved drafts. Clear credentials
  and ignore late requests on close/disposal; preserve focus trapping and status
  announcements. Show active compute, CPU fallback and pending runtime changes.
  Missing deployment prerequisites disable Install and block form submission.
  Keep their messages visible during edits, link to Server config and allow a
  fresh check. A valid network choice clears only the network prerequisite.
  Keep all `desktop.store.pg_*` texts in sixteen locales and the upstream icon /
  license under `img/desktop/store/`. Verify `TestPrintGuard*` and bundle `--check`.
- Store operation failures remain as escaped, accessible text on the app card
  until retry, including when install rollback removes the installed record.
  Notify before refreshing Desktop bootstrap; refresh failures must not hide
  the original operation error. Polling errors must remain visible as well.
- `software-store.js` adds `Einrichten` for installed `gods-eye-view` only.
  GET/PUT `/api/desktop/store/apps/gods-eye-view/config` returns flags/origins,
  never saved keys. Empty fields preserve, checkboxes explicitly delete, and
  pending changes remain visibly inactive after a failed container replacement.
  Keep the dialog keyboard accessible, focus trapped and disposed on app close. Every Store modal close clears credential values and attributes, removes its overlay, and ignores late asynchronous responses.
- Installation preselects the current AuraGo origin. The dialog accepts further
  exact HTTP(S) origins and explains optional LAN access/provider quota use,
  browser-visible Google/Cesium credentials, and secure-context microphone
  permission. Keep `desktop.store.gev_*` in all 16 Desktop locale files.
- `quickconnect-launchpad-chat.js` uses the existing sandboxed container-app
  frame, adds microphone only for this app, passes `aurago_lang` to the managed
  notice and keeps external-open disabled. No new proxy path or auto-start is
  introduced. Logo/license live under `img/desktop/store/gods-eye-view.*`.
  Papirus and WhiteSur register `gods-eye-view` with copies of that SVG carrying
  its MIT notice; keep them synchronized with the backend preferred-icon list.

### Texts and formats

- Store container-app frame errors, terminal-preview frame errors,
  store start toasts, and external-open notifications reuse
  `desktop.load_failed`. Do not dump raw `err.message` there.
- Store terminal-preview module load and in-preview stylesheet/script
  loads use `desktop.store_terminal_load_failed`. Wrap AuraLazyAssets
  and the fallback `onerror` so the asset URL does not leak. Call
  `t(key)` with no second argument. Leave
  `desktop.store_terminal_module_unavailable` for a loaded module
  without `render`.

### Terminal preview

- `store-terminal-preview.js` - CommandCode console-plus-preview
  host. CommandCode stays visible above an initially hidden shell drawer.
  Terminal toggles reuse its live sessions; Plus adds a shell in the same
  container working directory (`/workspace`). Only tab close, explicit restart
  and window disposal close shell sockets. Clipboard, focus and status remain
  session-scoped; hiding restores CommandCode focus. Keep all 16 locale labels,
  narrow-window layout and `TestDesktopStoreTerminalDrawerBrowser` aligned.
  Frame empty-state and start-toast failures reuse
  `desktop.load_failed`. Stylesheet and script loads wrap
  AuraLazyAssets and fallback `onerror` with
  `desktop.store_terminal_load_failed` so the asset URL does not
  leak. Loaded lazily. Exposes
  `window.StoreTerminalPreviewApp`.

### Store connections

- Ziro uses the same saved/revisioned connection flow with execute permission and
  translated export guidance; omit URL, credential and network fields because its
  worker reads saved Shared snapshots. The test only probes worker capabilities.
- Store connection hints explain app-owned authentication, selected IDs, FileBrowser source rights and PDF certificate selection in all sixteen Desktop locales. Tests remain read-only; saving does not run workflows or PDF operations.

### Container app frames

- Keep Node-RED's fixed-width header reachable by scrolling its existing
  sandboxed frame in the host, with keyboard buttons below 600 px. Verify
  `TestDesktopNodeREDNarrowWindowBrowser` after rebuilding the main bundle.

## Work Guidance

## Verification

- Verify `TestGodsEyeDesktopTranslations`, bundle `--check`, and opt-in
  `TestGodsEyeDesktopBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1` and
  `AURAGO_GEV_BROWSER=1`: reviewed image on 127.0.0.1:14173, allowed frame origin
  `http://127.0.0.1:18099`. The test exercises the globe, free live data, controls,
  resizing, close/reopen and key-free setup retrieval. Real provider acceptance
  remains separate from image adapter tests with synthetic responses.

## Child DOX Index

None.
