# Network Cameras

## Purpose

View and configure network cameras through AuraGo's go2rtc proxy, with person detection and push-to-talk.

## Ownership

- Files in `ui/js/desktop/apps/`: `network-cameras*.js`. Styles in `ui/css/`: `desktop-app-network-cameras.css`, `desktop-app-network-cameras-detection.css`.
- Related guides: `internal/persondetect/AGENTS.md`.
- `network-cameras.js` implements the Network Cameras app with a bounded
  snapshot grid, one selected live viewer, an optional four-stream live grid,
  administrator-only ONVIF/manual setup and stream management, and cleanup on
  minimize or close. It must use AuraGo viewer/thumbnail APIs only, must never
  receive or persist camera credentials, and stores only non-sensitive grid
  mode, selected-stream and non-sensitive main/substream role preferences. Loaded lazily by `module-loader.js` and
  exposes `window.NetworkCamerasApp { render, dispose, open }`. `network-cameras-media.js`
  owns shared media settings, role switching, diagnostics, incremental telemetry
  and deliberate push-to-talk. Load it before the app. Visible windows poll state
  every 5 seconds with at most one request; unchanged structures retain iframes,
  inputs and modal state. An unavailable API suppresses thumbnails, live frames
  and talk while preserving management and detection history. After 15 seconds
  of pending media, show the next status check and mark the stream offline.
  Resume ready frames in place without restarting capture. Revisions reload
  only that camera. Hold/release,
  pointer cancellation, blur, hiding and disposal stop microphone tracks, peer,
  heartbeat and the identity-bound server lease. Never start the microphone on a
  status update. Verify `TestDesktopNetworkCamerasMediaBrowser` in Standard/Fruity. An empty visible-ID
  set means no thumbnail requests; the no-`IntersectionObserver` fallback must
  explicitly mark all cards visible, and focus mode must stop grid polling.
  HTTP 202 mutation responses are saved partial successes: close the dialog,
  refresh state, and show the localized reconciliation warning. True save
  failures keep retryable manual sources and setup tokens in window memory.
  The third mode `detections` and the manage modal's Person detection tab are
  delegated to `window.NetworkCamerasDetection` (section "Network Cameras
  person detection"). Toasts go through `notify(state, message, type)`:
  `ctx.notify` needs `{title, message, type}`, never a bare string.

## Local Contracts

### Network Cameras person detection

- `network-cameras-detection-views.js` (constants, pure helpers and string-only
  markup builders, no DOM; `window.NetworkCamerasDetectionViews`),
  `network-cameras-detection-zones.js` (camera tab controller and zone editor;
  `window.NetworkCamerasDetectionZones`) and `network-cameras-detection.js`
  (detection mode runtime and settings dialog) load in this order before
  `network-cameras.js`, with `desktop-app-network-cameras-detection.css`. Public
  API: `window.NetworkCamerasDetection = { mount, unmount, cameraSettingsMarkup,
  bindCameraSettings, validateCameraSettings }`; each file stays below the
  1100-line budget.
- `network-cameras.js` stores the mode `detections` (`coerceMode`), mounts into
  `[data-role="detection"]` from `draw` (`syncDetection`), unmounts with
  `{ keepState: true }` when the window is hidden or another mode is shown, and
  forgets the state in `dispose`. The manage modal shows General | Person
  detection tabs to admins (both panels rendered once, toggled with `hidden`);
  `PATCH streams/<id>` carries `detection` only when the tab changed it, after
  `commitDrawing()` (closes a zone being drawn; under 3 points it blocks the
  save with `zone_unfinished`) and `validateCameraSettings`. The server MERGES
  that object per key and rejects `null` and unknown keys, so `cameraPayload`
  sends exactly the C5 keys with the full `zones` list. `detection_enabled` is
  top-level in app/state and copied onto the stream for `cam_global_off`.
- Launch contexts `{event_id, camera_id}` (person detection toasts, kept by the
  notification center) open mode `detections` on that event: `render` reads
  them from its context, `open(windowId, context)` handles an open window and
  is called from `openApp` in `core/window-shell-runtime.js` (main bundle:
  `npm run build:ui`). `mount(…, { launch })` sets the camera filter and loads
  `events/<id>` even when the event is not on the loaded page. A 404 /
  `event_not_found` on `events/<id>` (the change feed has no tombstones)
  drops the event, closes the detail and shows `detection.event_gone`.
- The camera tab shows `detection.cam_restart_hint` under the detection switch
  (`aria-describedby`): while go2rtc runs, toggling recreates its container (a
  stopped go2rtc stays stopped).
- API base `/api/desktop/integrations/go2rtc/detection/`. The first mount of a
  window runs `state?since=0` (a snapshot: status + arm log; its events are
  ignored, they come paged from `events?…` with `before`), then
  `state?since=<cursor>` every 5 s only while mounted; a remount with kept state
  resumes the cycle. A settings save or "Activate" clears `lastPollAt`, so the
  remount from `reloadAppState` polls at once. The settings dialog and
  "Activate" need `detection_settings` from `GET app/state` and send the FULL
  object (`PUT settings` replaces); they never save guessed values.
- Ids are int64 around 1.8e12: read them only through `idOf()` (safe-integer
  check, no float parsing). Times are ms UTC; `next_change` shows in the browser
  zone, while the strip (when the zones differ) and the schedule editor show the
  server zone from `ArmState.time_zone`/`utc_offset` (`serverZone()`; a UTC
  server reads "UTC").
- Zone editor: points snap within 0.015 of a frame edge (the server maps with
  0.01); polygons keep the default nonzero fill rule (`evenodd` is forbidden);
  a zone under 0.01 % of the frame or with collinear points warns
  `zone_flat`; names are trimmed only when edited and carry `aria-invalid`
  over 48 runes; test results show localized texts, never server messages.
- Escaping: server strings only via `ctx.esc` or `textContent`; `innerHTML` only
  for region/skeleton strings, the zone SVG and the zone list (regression-
  tested); SVG from numbers; the test image only as `data:image/jpeg;base64,…`.
  No `alert/confirm/prompt`; deletion uses `ctx.confirmDialog`.
- Accessibility: `aria-pressed` arm and day buttons, ↑/↓/Home/End between
  timeline rows, ←/→ on the focused detail, Enter/Esc/Backspace in the zone
  stage, list-based zone rename/select/delete, one `aria-live` region, focus
  kept across re-renders via `data-focus-key`.
- Strings: `desktop.network_cameras.tab_general` and
  `desktop.network_cameras.detection.*` (including the server's alert
  keys, whose single-brace Go placeholders such as `{camera}` never go through
  the JS `{{…}}` interpolation) in all sixteen locales.

### Tuya camera setup

- `js/go2rtc-tuya.js` owns the shared account/setup dialog used by Config and Network Cameras; load it before the camera modules with `css/go2rtc-tuya.css`. Strings use `common.go2rtc_tuya.*` in all 16 common locales. Config adopts committed account/camera metadata without replacing other drafts.
- Entered credentials exist only in dialog drafts until save or disposal. Discovery selections are opaque; account checks test saved inputs explicitly. Probe each selected HD/SD quality; failed HD offers an explicit SD choice. Cancel/close/window disposal abort requests, drop late results and clear drafts.
- Tuya role settings hide RTSP transport/manual source controls. Talk is disabled without a confirmed source backchannel; reconcile `source_type` and `talk_supported` changes in the toolbar, stopping active talk if capability disappears. State refresh never recreates a microphone or unchanged viewer. Verify `TestGo2RTCTuya*Browser`, existing media browser smokes and `node scripts/test-ui-regressions.mjs`.

### Camera source types

- Shared module `js/go2rtc-source-form.js` + `css/go2rtc-source-form.css`, loaded by Network Cameras (module-loader) and the config page (`config.html`). Strings use `common.go2rtc_source.*` in all 16 common locales; the catalog comes from `GET /api/go2rtc/source-types` (`internal/config/go2rtc_source_types.go`).
- Secrets and built URLs live only in memory (form state) and are restored into inputs via DOM properties after redraws; they never appear in markup, attributes, localStorage or preferences. Tuya stays in its own dialog.

### App theme bridge

- Network Cameras live tiles and detail video stay dark viewports (`#05080d` /
  `#030509`); toolbar, cards, and modal chrome use `--nc-*` aliases mapped to
  `--vd-theme-*`. Online/offline and danger badges stay semantic.

## Work Guidance

## Verification

- Verify: `node scripts/test-ui-regressions.mjs` (four "Network Cameras person
  detection" contracts), `go test ./ui/ -run TestDesktopNetworkCamerasDetection`
  and, with `AURAGO_RUN_BROWSER_SMOKE=1`,
  `TestDesktopNetworkCamerasDetectionBrowser`,
  `TestDesktopNetworkCamerasZoneEditorBrowser`,
  `TestDesktopNetworkCamerasDetectionActivateBrowser`,
  `TestDesktopNetworkCamerasDetectionLaunchBrowser` (fake API with the real C4/C6
  shapes, browser in Europe/Berlin against a UTC server; screenshots in
  `reports/network-cameras-detection/`).
- Test: `node scripts/test-ui-regressions.mjs` ("go2rtc source form builds URLs").

## Child DOX Index

None.
