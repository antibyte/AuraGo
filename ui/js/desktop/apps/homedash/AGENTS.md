# HomeDash

## Purpose

Live dashboards for the home and this server: sensors, switches and system values at a glance.

## Ownership

- Files in `ui/js/desktop/apps/`: `homedash*.js`. Styles in `ui/css/`: `desktop-app-homedash.css`.
- Related guides: `internal/homedash/AGENTS.md`, `ui/js/homedash/AGENTS.md`.

## Local Contracts

- Files: `homedash.js` (`window.HomeDashApp = {render, dispose, visibilitySignal}`, the host: window chrome, banners, menus and the mount of the engine), `homedash-home.js` (`window.HomeDashHome`, the dashboard list and the first-run empty state) and `css/desktop-app-homedash.css` (host chrome). The engine files, the bundle `css/homedash.bundle.css` and their contracts are in `ui/js/homedash/AGENTS.md`. The module-loader entry `homedash` loads the engine files first, then `homedash-home.js` and `homedash.js`; the entry order is pinned by `TestHomeDashWiring`.
- Use the same target name for duplicate board cards, pinning, deletion, the switcher and the open title. Include the theme and update time when available, plus the position among equal names for ties. Never rename a saved board or identify it by its label instead of its ID.
- Registration: `BuiltinApps` row in `internal/desktop/types.go` (capability `homedash`, category `comms`, `Requires: ["homedash"]`). The icon `ui/img/desktop-icons/homedash.svg` is app-owned and reached through `logo_path` without a themed manifest entry (the ECalc precedent).
- Visibility rule (F11): the host's `visibilitySignal` reports visible while the document is shown, the `.vd-window` is not hidden, minimised, on another space (`vd-space-hidden`) and the app root intersects the viewport. The engine keeps entity subscriptions only while the signal is visible.
- Desktop policy: the `aurago:desktop-policy` event counts only the read-only flag, read from `readonly` or from the `read_only` alias (the alias mirrors `docker-manager-store`). On a read-only desktop the create menu items are disabled, the home view shows no create or delete buttons and its read-only note, and the dashboard view shows the read-only banner.
- Window context: `dashboard_id` and `page_id` are stored through `ctx.updateWindowContext` for session restore and passed back as the mount options.
- Menus (`ctx.setWindowMenus`): all dashboards, new starter, new empty dashboard and reload. The create items are disabled while the desktop is read-only, a request is busy, or the app is disabled or in error.
- Banners: the host draws `E.view.banners` in its own chrome (`.hdx-banners`). The retry action is `data-action="reconnect"`; the click handler ignores clicks inside the home view and the sheet layer.
- Delete: the confirmation is an `E.sheet` confirm with tone `danger`, mounted inside `.hdx-app` (the engine's sheet layer), starting on Cancel.
- Focus: `.hdx-app` sets `--accent` and `--accent-dim` to transparent, so the page-wide focus halo is gone and the theme focus outline (`--ds-focus-ring-width`, `--ds-color-border-focus`) is the only ring on the bar, banners, home and state buttons.
- The dashboard switcher owns its opening click. A cached list can resolve
  before the event reaches the document. Pass the switch button as the
  context-menu opener. Verify real mouse, Escape, Enter and arrow selection
  with `TestDesktopHomeDashSwitcherBrowser` and `npm run test:homedash`.
- Theme and scheme: the scheme comes from `document.body.dataset.scheme`. A MutationObserver on the body (`data-theme`, `data-scheme`, `data-fruity-mode`, `data-accent`, `data-animations`, `style`, `class`) calls `refreshLook` once per animation frame.
- Materials: chrome paints from `--vd-mat-*` tokens (buttons, bar, cards, canvas, headings) with `--vd-theme-*` and `--ds-*` fallbacks. `TestDesktopAppMaterialsAdoptedByApps` checks the adoption.
- HomeDash M3 host: the visibility signal treats an IntersectionObserver that has not reported yet as visible (`inView = null`); Home offers a third choice `create-ha` and a header button only when `state.templates` includes `home_assistant` and the desktop is not read-only (`onHa` -> `createHomeAssistant`); notices `template_empty` and `source_unavailable` (source named through the host's `sourceName`); banners `source_catalog_failed` and `template_omitted`; the window menu gains `homedash.menu.new_ha` under the same condition.
- Template re-read (M3): the host gets the template list from bootstrap (`state.templates`) and re-reads it (`refreshTemplates`) when Home is entered, when the window becomes visible again, and when the stream goes live after a drop. Each re-read clears the command locks (`clearLocks`), so a `403` lock does not outlive its cause. A Home Assistant create that omits entities shows the `template_omitted` banner with the count (`noticeCount`).
- Notices and live regions (M3): the Home notice is one `p.hdx-note.hdx-notice` with `role="status"`. It is always rendered and empty when there is nothing to say, so a new text is announced. The banner container is persistent for the same reason. Create buttons use `aria-disabled="true"` while a request is busy and keep their focus, and the click guard ignores clicks on them. A button whose own request is running also carries `aria-busy="true"`.
- Read-only from commands (M3): the engine's `readonly` event with `desktop: true` (a `desktop_readonly` answer to a command) switches the window to the read-only desktop: the create items are disabled, Home shows no create or delete buttons, and the dashboard view shows the read-only banner. The engine's per-entity locks are shown on the controls only, not as a window state.
- HomeDash M4 designer host (`homedash.js`; the engine side is in `ui/js/homedash/AGENTS.md`, "Designer (M4)"):
  - Mount options: `canEdit: true`; `ui.menu` maps to `ctx.showContextMenu` through `toDesktopItems`; `ui.focusWindow` to `ctx.focusWindow`;
    `ui.sheetHost` returns the host's `.hdx-app` element.
  - Window menus (`ctx.setWindowMenus`), item sets as in contract C3 of the engine guide: the Dashboard menu (home mode: New, Open,
    Import, Reload; with a dashboard: Rename, Duplicate, Delete, Export and Import added), the Edit menu (undo, redo, cut, copy,
    paste, duplicate, delete, select all, Look) and the View menu (Edit mode, Layout, Zoom to fit, Actual size, Fit to screen, Present).
    Zoom to fit and Actual size are checked items of one pair (`zoom_fit` is checked while the page is scaled, `zoom_actual` while it
    shows at 100 %); both are enabled only while the designer can scale the page (fit zoom below 1). Items come from
    `edit.actions`, so `disabled` and `checked` follow the engine. Keyboard shortcuts are display only: items carry `shortcutHint` and never `shortcut`, because
    `handleWindowMenuShortcut` only matches `shortcut`. The desktop shell keys stay in the engine's own root listener.
  - Context menus: `wireContextMenuBoundary(root, {onContextMenu})` asks `inst.contextMenu(ev)` and shows its items. `toDesktopItems`
    maps engine icon ids to desktop icon names with a text-glyph fallback, shows `shortcutHint` as the shortcut label, and leaves out
    items whose action is unavailable (plan rule B7; `{separator: true}` entries are kept).
  - Close guard: `ctx.setWindowBeforeClose(id, () => inst.beforeClose())`, cleared with `null` on dispose. A dirty lane or a lane at
    risk makes the close ask first (the engine's leave sheet, see the save lane in the engine guide).
  - Edit chrome in the host bar: `button.hdx-btn.hdx-edit[data-action=edit][aria-keyshortcuts="Control+E"]` (shown in view mode when the
    dashboard can be edited and no other window holds it); `div.hdx-elsewhere` with `button[data-action=show-editor]` when another
    window is editing; `div.hdx-save[data-phase]` in view mode when a lane of the open dashboard is not saved, with
    `button[data-action=retry-save]` while retrying. `.hdx-app[data-hdx-edit=design|view]` is written on every change, and
    `.hdx-app[data-hdx-edit="design"] > .hdx-bar` is hidden (the engine edit bar replaces it). Host banners stay visible in design mode.
  - Empty dashboard and first run: "Empty" on the home screen creates the dashboard and enters edit mode at once (`createEmptyAndEdit`,
    when `canEdit` and the view is not already editing). "Import…" is on the home screen (first run and list head) and in the
    Dashboard menu in home mode (`onImport` → `run('import')`).
  - Home-list delete keeps the host's own `sheet.confirm` and then removes the card (Q6). The open dashboard uses the engine confirm.
  - Sheets: the engine's `E.sheet` layer sits in `.hd-root` while a dashboard is open. On the home screen the engine root is hidden,
    so the import and other home-mode sheets are built on `.hdx-app` (`sheetHost`). The plan text says "inside `.hd-root`" only; the
    home-mode case is the code's behaviour (see "Plan differences" in the engine guide). Those sheets are styled under `.hdx-app`:
    the `.hd-sheet`, `.hd-btn` and `.hd-f-*` rules are scoped to `:is(.hd-root, .hdx-app)`, so the import sheets paint from the tokens
    on the host too.
  - Gate harness: the browser gates in `ui/desktop_homedash_designer_gates_test.go` are skipped unless `HOMEDASH_M4_SHOTS` is `1`
    or `all`; they need `HOMEDASH_M4_DIR` (the sheets go there, never into the repository), and `HOMEDASH_M4_LANG` and
    `HOMEDASH_M4_STATES` are optional. `HOMEDASH_M4_LANG` loads the desktop shell words of the same language as well as the HomeDash
    words, so one pass is one language end to end (the window menu follows it). The environment list and the run commands are in the
    engine guide, "Gate probes and the widget fit survey (M4)".
  - Tests: `npm run test:homedash` (the `host`, `home` and `app` suites), `TestHomeDashWiring`, `TestDesktopAppMaterialsAdoptedByApps`
    and the gate test above. The M4 browser tests are `TestDesktopHomeDashDesignerBrowser` (`ui/desktop_homedash_designer_browser_test.go`,
    the designer flow with the 60-widget drag budget and the zoom step), `TestDesktopHomeDashWidgetFitBrowser`
    (`ui/desktop_homedash_widget_fit_test.go`, the widget fit survey) and `TestDesktopHomeDashLiveHABrowser` (`internal/server`).

## Work Guidance

## Verification

- Tests: `npm run test:homedash` (the `host`, `home` and `app` suites), `TestHomeDashWiring`, `TestDesktopHomeDashControlsBrowser` (`ui/desktop_homedash_controls_browser_test.go`, run commands in `ui/js/homedash/AGENTS.md`) and `TestDesktopHomeDashBrowser` (`ui/desktop_homedash_browser_test.go`, run commands in `ui/js/homedash/AGENTS.md`), and `go test ./internal/desktop -count=1`.

## Child DOX Index

None.
