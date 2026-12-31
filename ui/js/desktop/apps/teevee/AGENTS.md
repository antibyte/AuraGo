# TeeVee

## Purpose

Watch public IPTV channels with German-first filtering and global search on a retro television set.

## Ownership

- Files in `ui/js/desktop/apps/`: `teevee*.js`, `fritz-tv.js`. Styles in `ui/css/`: `teevee.css`.
- `teevee.js` - IPTV player; `teevee-catalog.js` owns catalog loading,
  stream identities, search and display labels. Catalog HTTP throws the
  sentinel `iptv-org HTTP` without a status. `fetchJSON` must
  not call `t()`. `loadCatalog` shows `desktop.teevee_catalog_error`.
  Loaded lazily after `teevee-crt.js`, `teevee-catalog.js` (`window.AuraTeeVeeCatalog`),
  `teevee-playback.js` and `fritz-tv.js`. Exposes `window.TeeVeeApp`. The real-shell
  `TestDesktopTeeVeeBrowser` covers video, HLS/AES, origin fallback, controls and
  lifecycle; opt in with `AURAGO_RUN_BROWSER_SMOKE=1`.

## Local Contracts

- Both players cancel pending tuner requests on stop, replacement or disposal. Load `teevee-playback.js` before either player. Route external HLS manifests and subsequent HLS requests through the same-origin TeeVee proxy from the first request. Keep local playback, cable sessions and native HTTPS video direct. Preserve the explicit per-station CRT reconnect.
- Share Internet HLS audio selection in `createHls`. Replace a described default with an ordinary rendition, preferring the same language. Preserve ordinary defaults and description-only groups. Cable audio selection belongs to the server.
- Both players may retry a cable decode failure once with conversion after releasing the original tuner. Keep this choice in memory per station. Skip shared leases, converted streams and network errors.

### Texts and formats

- Teevee catalog timeouts and HTTP failures show
  `desktop.teevee_catalog_error`. `fetchJSON` throws the sentinel
  `iptv-org HTTP` without a status and must not call `t()` (it is
  module-level). `loadCatalog` must not dump `err.message`. Call
  Teevee `t(key)` with no second argument. Do not hardcode English
  `Catalog request timed out` or `iptv-org HTTP ` plus a status.
  Leave playback `formatPlaybackError`.

### App theme bridge

- TeeVee is a theme-independent wood/metal CRT receiver. Its visual source is
  `documentation/assets/teevee-retro-reference.png`; retain the real shell menus
  and window actions. Keep all `.teevee-*` out of the theme bridge.
  CRT bezel/tube proportions follow the reference at every window size; fit the
  initial receiver bounds proportionally to the desktop, then enforce the
  1140x540 minimum so the left sidebar stays visible, including session restores.
  On smaller desktops, phones and tablets, use the native container-responsive
  layout without forcing a wide workspace; the tube remains proportional
  independently of window bounds.
  Free header space, including the decorative model logo, stays draggable.
  Hide the on-tube fullscreen button two seconds after the first `playing` event
  per stream; tube hover or keyboard focus reveals it. Reset the timer on source
  reset/stop/disposal, and preserve this behavior with reduced motion enabled.
  Material and icon provenance lives in `ui/img/teevee/README.md`. CRT and glass
  have separate, persisted View switches. The one existing video element owns decoding/audio;
  `teevee-crt.js` owns only rendering. Blocked texture access or WebGL failure
  preserves native playback with a labelled basic filter. Never force CORS or
  globally proxy all streams to enable effects. Explicit reconnect applies only
  to the current station. Cancel renderer work while hidden/minimized and dispose
  callbacks, observers and GPU resources. Keep `playbackID` and catalog guards.
  Browser DPR checks await decoded-frame buffer resizing rather than a fixed delay;
  retain the 1920x1440 buffer caps and native playback checks.

## Work Guidance

## Verification

## Child DOX Index

None.
