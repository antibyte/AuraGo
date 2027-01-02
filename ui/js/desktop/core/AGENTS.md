# Desktop shell

## Purpose

The shell around the Virtual Desktop apps: windows, taskbar, spaces, widgets, sounds, dialogs and sessions.

## Ownership

- `ui/js/desktop/core/` holds the shell runtimes and the app loader `module-loader.js`; `ui/js/desktop/sound/` holds the sound engine and its themes. Themes, wallpapers and the other shell surfaces are described in `ui/AGENTS.md`, the apps in `../apps/AGENTS.md`.
- Related guides: `ui/AGENTS.md`, `ui/js/desktop/apps/AGENTS.md`, `ui/js/desktop/screensavers/AGENTS.md`.
- The phone scripts in this folder (`sip-phone-*.js`) belong to `../apps/sip-phone/AGENTS.md`.

Shell chrome helpers live in the main desktop bundle (not lazy apps):
`core/sound-runtime.js` (opt-in UI sounds, see *Desktop UI sound contract*; the
lazy `bundles/desktop-sounds.bundle.js` holds the `sound/` modules),
`core/screensaver-runtime.js` (opt-in idle detection and wake
handling; the lazy overlay and scenes live in `js/desktop/screensavers/`,
see its child contract), `core/session-runtime.js` (session restore, dock pins, recent files, default
apps), `core/spaces-runtime.js` (three virtual desktops / Spaces v1: window
`spaceId`, hide-without-dispose, session snapshot v2, taskbar pager, Ctrl+Alt
arrows; disabled on compact viewport), `core/shell-chrome-runtime.js`
(notification center, clock popup, hold window switcher, shortcuts overlay),
`core/spotlight-runtime.js` (Ctrl+K mixed search), and
`core/window-shell-runtime.js` (widget frames, standalone widgets,
`openApp`). Widget-frame and standalone-widget empty-state load
failures use `desktop.load_failed`. Standalone Webamp notifications
map `desktop.winamp_unsupported`. Weather HTTP throws the sentinel
`HTTP` without a status; the catch interpolates
`desktop.weather_load_error` with `desktop.weather_network_error`
only. Widget persist toasts (location, auto-size, bounds) use
`desktop.widget_update_failed`. Styles:
`ui/css/desktop-chrome.css` (bundled into `desktop-shell.bundle.css`).
Persisted keys: `windows.restore_session`, `appearance.dock_pins`,
`session.windows` (snapshot v2 with `activeSpaceId` and per-window `spaceId`
plus optional `alwaysOnTop`),
and `files.default_apps` via `/api/desktop/settings`.
The shell owns its settings writer; the pet runtime's private writer is not
available to session, dock or default-app helpers. Enabling session restore
captures current windows immediately; `pagehide` flushes pending geometry with
a keepalive request. Startup restores before opening an `?app=` deep link,
preserving separate instances and the normal bounds of maximized windows.
Verify actual save/reload behavior with `TestDesktopSessionRestoreBrowser`.

## Local Contracts

### Desktop UI sound contract

- Opt-in via `sound.enabled` (default off). Persisted keys
  (`internal/desktop/types.go`): `sound.enabled`, `sound.theme` (`desktop`, which
  follows the desktop theme, or one of the 16 sound set ids), `sound.volume`, the
  category switches `sound.windows`, `sound.notifications`, `sound.navigation`,
  `sound.files`, `sound.interface` and `sound.startup` (all default on).
- Shell API: `desktopSound(eventId)` only. No playback when disabled, tab hidden,
  session restore, category off, or before the first user gesture unlocks audio.
  The start sound is the exception: it plays without a gesture only when the browser
  lets the audio context run (the runtime tries to resume it for up to 200 ms), and
  it is never played later. Preview in Settings
  may render/play without changing the saved theme.
- Event vocabulary: 26 shell events in 6 categories. `windows` (`window.*`),
  `notifications` (`notify.*`), `navigation` (`menu.*`, `space.switch`), `files`
  (`dialog.*`, `file.*`), `interface` (`ui.*`) and `startup` (`session.start`). Hooks
  live in window shell/interactions, notifications, menus, spaces, dialogs, file drops
  and the sound runtime's touch feedback — no business-logic changes.
- Adding an event: add it to `EVENTS` and `ROLES` in `sound-engine.js`; to
  `EVENT_CATEGORY`, `EVENT_VARIANTS` and `PREWARM_ORDER` in `sound-runtime.js`; give
  it a sound in all 16 `theme-*.js` files; and extend `TestDesktopSoundThemeEvents`.
- Sound sources in `ui/js/desktop/sound/` attach to `self`, because they run in a
  Worker and in Node. They use no `Math.random()`, no DOM and no Web Audio. The part
  list is `scripts/desktop-sound-bundle-parts.js`, read by `scripts/build-ui-bundles.js`
  and the Node tools.
- Themes are data only, validated by `DesktopSoundEngine.defineTheme`. Each
  `theme-<id>.js` makes one `defineTheme` call with plain data; local helpers that only
  build its note lists are allowed. `validateTheme` also rejects a note above a model's
  frequency ceiling (only `string`, 4000 Hz, plus a 54-cent detune allowance) and an item
  that starts within 0.01 s of the role maximum length. Lookups ignore inherited property
  names. Every theme defines all 26 events. Theme effects live
  in `fx` (Voxel World, Green Slime and Orbit only), and an effect never sets `space`
  (effects use no room reverb).
- Gates in `scripts/test-desktop-sounds.mjs` (run by `npm run test:desktop-sounds`, also
  in CI): loudness within ±0.5 LU of the target, or a peak-limited sound at most 3 LU
  under it; true peak at or below −3 dBTP; natural length within the role maximum; energy
  below 90 Hz at least 30 dB under the total; variants within 1 LU of each other; mirrored
  pairs and themes rendering different audio. A new theme or sound must pass them, and
  character is judged by listening, not by the gates.
- Rendering happens in a Worker (`bundles/desktop-sounds.bundle.js`) with a
  main-thread fallback, used after a Worker error or when the first reply takes over
  4 s. `window.DesktopSoundsRenderGate` is the test seam for delaying renders: while
  it holds a promise, each render reply waits for it to settle.
- A shell sound whose buffer arrives later than its category's `LATE_MS` limit after
  its request is dropped: 800 ms notifications, 400 ms files, 200 ms windows, 150 ms
  navigation, 120 ms interface, 150 ms for any other category. Notices and dialogs
  tolerate a cold cache; window, menu and touch sounds stay tight. `session.start` uses
  `START_WAIT_MS` and theme effects their `THEME_FX` expiry instead. Previews wait for
  their buffers.
- Touch feedback: `change` on `.vd-switch > input[type="checkbox"][data-setting-key]`
  and the Quick Settings checkboxes (`ui.toggle.on` / `ui.toggle.off`); `input` on
  `input[type="range"].vd-setting-range[data-setting-key]` and the Quick Settings range
  (`ui.tick`, at most one per 45 ms); `click` on `#vd-taskbar-apps .vd-dock-button` and
  `#vd-taskbar-apps .vd-task-button` (`ui.select`). An element inside
  `[data-sound="off"]` is skipped. Apps do not call `desktopSound` for their own clicks.

### Windows

Resize handles in `core/window-interactions-runtime.js` honor the shell's
per-window minimum width/height, including the fixed opposite edge on west/north drags.
Free titlebar/menubar space supports dragging and double-click maximizing;
buttons and menu popovers remain excluded from those gestures.

- `openApp(appId, { reload: true })` draws the open window of an installed app anew, for the program that has just published it;
  without the option, and for built-in apps, the window only comes to the front. `sdk-events-bootstrap.js` passes the desktop event
  `code_studio_run` on as `aurago:code-studio-run`. Verify `TestDesktopOpenAppReloadBrowser`.
- Shared window placement and resize reserve the taskbar or the dock's raised
  footprint in compact/short workspaces. A non-resizable window returns to its
  registered or saved size when space returns; saved custom dimensions stay
  authoritative. `TestDesktopCalculatorLayoutBrowser` covers rotation and dock
  clearance.

### Spaces v1 contract

- Exactly three spaces (`1`, `2`, `3`); no create/delete in v1.
- Normal windows get `spaceId` from the active space at open time; session
  restore reads stored `spaceId` (fallback space `1`).
- Space switch hides other windows (`vd-space-hidden` / `data-space-hidden`) but
  does not dispose them; minimize and space-hide stay independent.
- `icon-layout-runtime.js` owns the places of the desktop icons. The grid measures the taskbar (`desktopIconBarArea`);
  `--vd-icon-overhang` adds what a skin draws above the bar's box, `--vd-icon-bar-inset` is the free room at each side
  of a dock at its widest. Dock values stay fixed: a dock that grows or folds must not move icons. A saved place is
  kept as long as it is visible; an icon the bar or the lower edge would hide is shown in the nearest free cell without
  rewriting its saved place. Icons cannot be dragged behind the bar. Verify `TestDesktopIconLayout*Browser` (all themes).
- Desktop icons, widgets, and gadgets stay global across spaces. Wallpaper is
  per space (`appearance.wallpaper_by_space`) and falls back to
  `appearance.wallpaper`; compact viewport keeps one shared wallpaper.
- Taskbar/dock pins stay global; running window buttons and Ctrl+Tab switcher
  list only the active space.
- Fruity lists every user-facing app with `dock_visible !== false`, with pins
  first and no fixed item limit. Hidden apps appear temporarily only while
  running on the active space. Keep hover-label headroom inside `.vd-dock-scroll`
  so its vertical overflow clip cannot leave label fragments above the dock.
  The headroom is transparent to the pointer (`pointer-events: none` on
  `.vd-dock-scroll`): clicks, hover and wheel above the bar reach the window
  behind it. `.vd-dock-track` takes the pointer instead and reaches over the
  bar's `--vd-dock-bar-pad-top`/`--vd-dock-bar-pad-bottom`, so wheel scrolls the
  dock anywhere on the bar; keep those properties equal to the bar's padding.
  Verify `TestDesktopDockHeadroomPassesThePointerToWindowsBrowser`.
- `findExistingAppWindow` prefers the current space; a match in another space
  triggers `switchSpace` then focus (no duplicate window).
- Compact viewport (`isCompactViewport()`) keeps single-space behavior and hides
  the pager.

### Spaces overview contract

- UI label is **Flächenübersicht / Spaces overview** — never reuse the Mission
  Control app name.
- Exactly three columns (`1`, `2`, `3`); overview does not create spaces.
- Window cards reuse `windowPreviewMarkup()` from the taskbar thumbnail helper;
  minimized windows stay visible as dimmed cards.
- Click column background switches space; click card switches, focuses, and
  closes; drag card to another column calls `moveWindowToSpace()` and re-renders.
- Shortcuts: `Ctrl+Alt+ArrowUp` and `F3` toggle; `Ctrl+Alt+ArrowDown` closes;
  `Ctrl+Alt+ArrowLeft/Right` keep cycling spaces.
- Pager: short click switches; ~400ms hold or second click on the active space
  opens overview.
- Show Desktop uses `toggleShowDesktop()` peek/restore for visible windows on the
  active space only; peek set clears on focus or `openApp()`.
- Compact viewport disables overview and keeps legacy single-window Show Desktop.
- Snap left/right entries in the window context menu call `applyWindowSnap()`.

### Window always-on-top contract

- Normal windows can pin above other windows via the window context menu.
  Pet and SIP gadgets keep their own always-on-top settings; they are not
  windows and stay siblings above `#vd-window-layer`.
- On-top windows use Z-band `200000` inside the window layer. Focusing a
  normal window must not jump that band. `normalizeWindowZIndexes` keeps both
  bands. Gadgets stay out of this band.
- Always-on-top stays space-scoped. Hidden on other spaces. Not global.
- Session snapshot v2 stores `alwaysOnTop` additively. No version bump to 3.

### Widget config contract

- Sticky notes are individual `type: sticky-note` records. Their manager and
  context-menu deletion uses `desktop.sticky_delete` / `sticky_delete_msg` to
  explain that only this note and its content are removed; creation remains
  available. Reserve `widget_delete_permanent` for custom widget registrations.
- `builtin-printer` is hidden by default and added through the widget drawer.
  It uses the shared 320px widget width, remembers the selected configured ID in browser storage,
  polls read-only status every 30 seconds while visible, and shows progress,
  available estimated remaining time, layers, nozzle/bed temperatures and filename.
  Elegoo `TotalTicks - CurrentTicks` is seconds; absent timing is never estimated
  from progress. Text uses `desktop.widget_printer_*` in all 16 desktop locales.
- `builtin-fritzbox` (`core/widget-fritzbox-runtime.js` plus the pure SVG/format
  helpers in `core/widget-fritzbox-charts.js`) is hidden by default, uses the
  shared 320px width at 300px height and reads only
  `GET /api/desktop/fritzbox/overview?sections=...`. Pages (connection, traffic,
  devices, telephony) are a pager with `role="tablist"` dots, arrows,
  Arrow/Home/End keys, horizontal wheel/trackpad gestures and touch/pen swipe;
  the last page persists in `localStorage` key `aurago.desktop.fritzbox.page`.
  The widget card captures every pointer on `pointerdown` so it can be moved,
  therefore a mouse never starts a swipe and swipe move/up/cancel handling
  listens on `window` in the capture phase (removed in the cleanup); a swipe
  aborts when the card enters `vd-dragging` or a long press triggers. Never
  attach the swipe's `pointerup` to the viewport alone. Sections whose capability
  is off are dropped; `fritzbox_disabled` shows `widget_fritzbox_disabled_hint`
  and stops polling. Polling: connection every 5 s while visible (keeps the
  traffic history continuous on every page), devices/telephony every 60 s plus
  a targeted refresh when their page opens with data older than 20 s, system
  every 5 min; `visibilitychange` pauses, `AbortController`
  cancels in-flight requests, and `registerWidgetCleanup` releases timers,
  observer and listeners. Traffic history is a client-only ring buffer
  (`fritzMergeMonitorSamples`, max 180 samples) seeded from the router online
  monitor; no backend sampler exists. All router text (host names, caller
  names, numbers, IPs, SSIDs) renders via `textContent`; `innerHTML` receives
  only the static shell, numeric SVG markup and trusted glyphs. Compact mode
  (`is-compact`) engages below 280px via `ResizeObserver`. Strings use
  `desktop.widget_fritzbox_*` plus reused `desktop.copy`, `desktop.copied`,
  `desktop.retry`, `desktop.load_failed`, `desktop.system_info_updated` and
  the sysmon byte/uptime formatters in all 16 desktop locales.
- Fritz!Box overview errors belong to individual sections. Preserve a failed
  section across unrelated partial polls and clear it only after its own
  successful read or capability removal. Name the affected sections in the
  banner; a telephony/device failure must not mark fresh connection data stale
  or claim the router is unreachable. Request failures use a neutral data-load
  message. Verify the partial-error and recovery cases in
  `TestDesktopFritzBoxWidgetBrowser`.
- All widget cards, including sticky notes and generated iframe widgets, use
  `widgetWidth()` (320px, reduced only for a narrower workspace). Content resize
  changes height only. Stored legacy widths must not override the shared width.
  `snapWidgetPosition()` applies an 8px grid during drag and restore, with edges
  rounded inward after workspace clamping. Default stacks stay on that grid;
  drag persistence stores the displayed position and dimensions.
- Weather location lives in `widget.Config.location` (`{ lat, lon, name, country }`).
  `localStorage` key `vd-weather-location` is a one-time import only. After a
  successful POST upsert, stop using it as the source of truth.
- Auto-size persists as `widget.Config.auto_size`. Default is on when the flag
  is missing. Top-level `auto_size` is dropped by the Go `Widget` struct — do
  not add a Go field unless Config cannot round-trip.
- POST `/api/desktop/widgets` replaces the entire `config_json`. Always send a
  merged full config. PATCH stays visibility-only.
- The widget context menu owns the auto-size toggle (`desktop.widget_auto_size`).
  Readonly denies the mutation. Weather location saves use `skipReload` so the
  card does not remount.
- Weather chrome and WMO labels use `desktop.weather_*` keys in all 16 desktop
  locales. Do not hardcode English weather UI or WMO labels.
- Builtin widget catalog titles are UI-only via `widgetDisplayTitle`. Stored
  `widget.Title` stays the seed. Do not send the translated title in POST/PATCH.
- Widget chrome errors and the sysmon host label use `desktop.quickchat_error`,
  `desktop.widget_update_failed`, and `desktop.system_info_host`. Weather
  HTTP throws the sentinel `HTTP` without a status. The weather catch
  interpolates `desktop.weather_load_error` with
  `desktop.weather_network_error` only. Persist toasts for location,
  auto-size, and bounds use `desktop.widget_update_failed`. Do not dump
  `err.message` or an HTTP status there. Do not hardcode English there.
- Sysmon uptime units and weather wind speed use
  `desktop.system_info_uptime_days_hours`,
  `desktop.system_info_uptime_hours_minutes`,
  `desktop.system_info_uptime_minutes`, and `desktop.weather_wind_kmh`. Do not
  hardcode `d`/`h`/`m` or `km/h`.
- Sysmon memory, disk, and network sizes use `desktop.bytes`,
  `desktop.kib`, `desktop.mib`, `desktop.gib`, and `desktop.tib`. Do not
  hardcode `B`/`KiB`/`MiB`/`GiB`/`TiB` there. Leave the `/s` rate suffix.
- The opt-in `builtin-meshcore` widget (`core/widget-meshcore-runtime.js`)
  reads only `GET /api/meshcore/messenger/bootstrap` (conversations, status,
  enabled) and refreshes on the metadata-only `aurago:meshcore-change`
  document event plus a 30 s visibility-gated poll; all listeners and timers
  are released via `registerWidgetCleanup`. Rows open the `meshcore` app with
  a validated 64-hex `conversation_id`. A protected conversation always shows
  the lock placeholder, including when a preview string is present, and is
  never revealed; radio text renders via `textContent` only. Strings use `desktop.widget_meshcore_*` plus reused
  `desktop.meshcore_*` keys in all 16 desktop locales.

### Shell texts and errors

- Shell new-file and new-folder prompt defaults use
  `desktop.new_file_default` and `desktop.new_folder`. Do not hardcode
  `untitled.txt` or `New Folder` in those prompts. Leave editor path
  fallbacks as `untitled.txt`.
- Widget-frame and standalone-widget empty-state load failures reuse
  `desktop.load_failed`. Standalone Webamp notifications map the
  same unsupported sentinel and reuse `desktop.load_failed` for
  other load failures. Do not dump raw `err.message` there.
- Generated-app iframe title fallback uses
  `desktop.embed_frame_title`. Host SDK error fallback uses
  `desktop.embed_bridge_failed`. Do not hardcode English
  `Aura Desktop app` or `Desktop bridge request failed` there.
  Leave `aura-desktop-sdk.js` last-resort English when the parent
  sends no error text.
- Host clipboard throws use `desktop.clipboard_read_unavailable` and
  `desktop.clipboard_write_unavailable`. Do not hardcode English
  `Clipboard read/write is not available` there. Leave other SDK
  throws and `aura-desktop-sdk.js` last-resort English unchanged.

### Taskbar and window previews

- At 540 px and below, the Standard taskbar keeps the window overview and running
  app buttons reachable, moves tray controls into its More group, and leaves
  pinned-only launchers in Start. Its open state participates in frame-reported
  shell-menu dismissal. Escape closes More, restores focus to its trigger, and
  consumes the full key sequence through keyup so an active SDK frame receives
  no unmatched Escape. Verify both themes at 320, 390 and 430 px, then measure
  the Standard taskbar at 431, 460, 480, 540 and 640 px with
  `TestDesktopCompactTaskbarBrowser`.
- Standard-theme taskbar window buttons and Fruity dock app buttons show a
  hover/focus thumbnail preview (`.vd-taskbar-thumbnail`) for windows on the
  active space only. Compact viewport and coarse-pointer layouts disable
  previews. Dock hover must not call `findExistingAppWindow` (that switches
  spaces). Win/Meta+Arrow snaps the active window; Ctrl+Alt+Arrow keeps
  cycling spaces.
- Thumbnails use inert sanitized DOM when suitable; sensitive/editable content,
  iframe-heavy windows and live canvas/media use icon/title replacement cards.

## Work Guidance

## Verification

- Verify with `npm run test:desktop-sounds`, `npm run check:ui`,
  `TestDesktopSoundRuntimeMarkers`, `TestDesktopSoundHookMarkers`,
  `TestDesktopSoundThemeEvents`, `TestDesktopThemeFxSoundRuntimeContract`,
  `TestGreenSlimeSoundFxContract`, `TestDesktopSoundSettingsUIMarkers`,
  `TestDesktopSoundTranslations`, `TestDesktopSettingsSymbolicIconAssetsStayCompact`
  (the speaker icon), the settings service test
  (`TestServiceSettingsUseDefaultsAndValidateWrites`), and the opt-in browser tests
  `TestDesktopSoundBrowser` and `TestDesktopThemeSensoryBrowser`
  (`AURAGO_RUN_BROWSER_SMOKE=1`).
- `go test ./ui/ -run TestDesktopWidgetConfigPersistence`
- `go test ./ui/ -run TestDesktopWeatherWidgetI18n`
- `go test ./ui/ -run TestDesktopWidgetDisplayTitle`
- `go test ./ui/ -run TestDesktopShellPromptDefaultsI18n`
- `go test ./ui/ -run TestDesktopEmbedFrameI18n`
- `go test ./ui/ -run TestDesktopHostErrorI18n`

## Child DOX Index

None.
