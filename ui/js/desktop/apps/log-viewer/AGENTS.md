# Log Viewer

## Purpose

Browse and tail AuraGo log files with live streaming and filters.

## Ownership

- Files in `ui/js/desktop/apps/`: `log-viewer*.js`. Styles in `ui/css/`: `desktop-app-log-viewer.css`.
- `log-viewer*.js` implements Log Viewer, a first-party desktop app for
  browsing and tailing AuraGo log files. Load order is
  `log-viewer-filters.js`, `log-viewer-views.js`, then `log-viewer.js`. Exposes
  `window.LogViewerFilters`, `window.LogViewerViews`, and
  `window.LogViewerApp = { render, dispose }`. Every window owns its
  `EventSource` (with exponential backoff reconnect or 2s tail poll fallback),
  ring buffer, debounced whole-file search abort controller, resize observer,
  keyboard handlers, `aurago:desktop-policy` listener, and timers and must
  close them in `dispose`. Styles are scoped under `.vd-logviewer` with
  fixed window grid tracks (`.vd-window-content:has(> .vd-logviewer)`),
  container-query responsive drawers (`lv-root`), persistent banner slot
  outside the virtualized rows, and a bottom status bar. The virtualized log
  scroller keeps native incremental wheel movement in both directions; disable
  browser scroll anchoring where rows are replaced. Visible strings use
  `desktop.app_log_viewer` plus `desktop.log_viewer_*` in all 16
  `ui/lang/desktop/*.json` files. File-list sizes use `desktop.bytes`,
  `desktop.kib`, `desktop.mib`, `desktop.gib`, and `desktop.tib`.
  Download is hidden when the desktop is readonly; the backend also returns
  HTTP 403 for `/api/desktop/logs/download` in that mode. Verify
  `TestDesktopLogViewerRegistrationAndLifecycle`,
  `TestDesktopLogViewerBytesI18n`, `TestDesktopLogViewerWheelScrollBrowser`,
  and `TestDesktopLogViewerWorkbenchBrowser`.
- `log-viewer-filters.js` / `log-viewer-views.js` / `log-viewer.js` - Log
  Viewer: collapsible file sidebar with filter/sort, virtualized tail list
  with inline attribute tokens and search highlighting, level/solo/regex/issue
  filters, persistent alert banner, detail inspector drawer with surrounding
  context, status bar, dedicated per-window `EventSource` to
  `/api/desktop/logs/stream`, and readonly-gated download. Exposes
  `window.LogViewerFilters`, `window.LogViewerViews`, then
  `window.LogViewerApp`.

## Local Contracts

### Texts and formats

- Log Viewer file-list sizes use `desktop.bytes`, `desktop.kib`,
  `desktop.mib`, `desktop.gib`, and `desktop.tib`. Do not hardcode
  `B`/`KiB`/`MiB` there.

### App theme bridge

- Log Viewer level colors and log-line semantics stay readable; toolbar,
  sidebar, and pane chrome use theme tokens.

## Work Guidance

## Verification

## Child DOX Index

None.
