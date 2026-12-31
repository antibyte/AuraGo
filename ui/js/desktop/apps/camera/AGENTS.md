# Camera

## Purpose

Capture photos and videos in the browser, then save, share or analyze them.

## Ownership

- Files in `ui/js/desktop/apps/`: `camera*.js`. Styles in `ui/css/`: `camera.css`.
- `camera.js` implements the Camera app (device webcam): photo mode with
  optional self-timer countdown, mirror toggle and rule-of-thirds grid, and
  MediaRecorder-based video mode with a centered REC badge. Live video, photo
  preview and clip preview stack absolutely inside the viewport (never in-flow
  flex siblings — that squeezed each into one half); the `[hidden]` guard in
  `camera.css` must keep beating author display rules. Photo previews offer
  retake/save (`Pictures`)/download/clipboard-copy/send-to-agent and opening in
  Pixel; clip previews offer retake/save (`Videos`)/download and Video Studio
  handoff (see Local Contracts). Narrow action rows wrap controls and labels while
  retaining 44px targets. A session-only recents strip (max 12, data-URL thumbnails)
  re-opens captures. Camera network access is limited to `/api/desktop/upload`
  and `/api/desktop/chat/stream`; preview state does not persist across windows.
  Disable capture, recording shortcuts and context-menu capture until the live
  video track has a current frame; keep the error and retry path reachable.
  Starting video recording always requires an explicit capture action.
  `dispose()` must stop tracks, cancel countdown/record clocks, stop the recorder
  (discarding the clip), revoke the clip object URL and detach `devicechange`.
  Exposes `window.CameraApp { render, dispose }`.
- `module-loader.js` loads `camera-creative.js` before `camera.js`. The creative
  module owns the photo-only options panel (five looks, five zoom steps,
  `auto`/`1:1`/`4:3`/`16:9` framing), the crop mask and the recording pause
  button. Its DOM-free `sourceRect(video, viewport, ratio, zoom)` mirrors
  `object-fit: cover`: the mask, the CSS zoom transform and the captured canvas
  all use the same source rectangle, so a photo shows exactly what the live
  view framed. `capture()` bakes the look through `CanvasRenderingContext2D.filter`.
  Looks are disabled with a translated reason when canvas filters are missing;
  pause is disabled with a translated reason when MediaRecorder lacks
  `pause()`/`resume()`. Paused time stays out of the REC clock and the badge
  switches to the paused label. Controls are session-only, close on video mode,
  preview and outside clicks, and disconnect their `ResizeObserver` on dispose.
  Without `window.CameraCreative` the app falls back to full-frame, unfiltered
  captures, so Node and browser fixtures loading `camera.js` alone keep working.
  The error banner offers a retry button and toggles expose `aria-pressed`.

## Local Contracts

- A photo or video handoff reuses the desktop upload. The request sends `unique=1` and `If-None-Match: *`, then keeps the returned `Pictures/` or `Videos/` path. The same capture is not uploaded again. A closed window drops a late result.
- Photo opens Pixel with `forceNew: true`. Video passes `importPath` and `importToken` once. Those fields are not stored on the window session context, so a restored window does not import again.
- Video Studio asks for an existing project, a new project, or cancel before import. Cancel leaves the file in `Videos`. Import uses one `Idempotency-Key`, the media library only, and the existing dirty-save guards. A second handoff does not replace an open choice or unrelated dialog. Escape follows the same cancellation path as the dialog buttons.
- While Video Studio loads, the window record retains one transient offer outside its session context; rendering consumes it once.

### App theme bridge

- Camera viewport stays black (`#000`) for live preview; toolbar and controls
  use `--cam-*` aliases mapped to `--vd-theme-*`. Error banner keeps semantic
  danger colors.

### Texts and formats

- Visible strings use `desktop.camera_*` keys in all sixteen
  `ui/lang/desktop/*.json` locales. Verify `go test ./ui -run 'DesktopCamera'`,
  `npm run test:camera` (also chained into `test:ui-regressions`) and the
  `apps/camera.js` case of `scripts/test-desktop-email-adapters.mjs`.

## Work Guidance

## Verification

- Verify `TestDesktopCameraHandoffBrowser`, `TestDesktopVideoStudioCameraImportBrowser`, `TestDesktopCameraHandoffIntegrationBrowser` and `TestDesktopVideoStudioStartMenuBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1`.

## Child DOX Index

None.
