# WebAmp launcher

## Purpose

Winamp-style music player for workspace audio files. The app id is `music-player`; the native Music Player is the separate app `audio-player`.

## Ownership

- Files in `ui/js/desktop/apps/`: `webamp-keyboard.js`, `planning-gallery-music.js`. Styles in `ui/css/`: `desktop-app-planning.css`.
- `planning-gallery-music.js` - Webamp music.
  Bundled in the main shell. Webamp unsupported-browser errors
  use `desktop.winamp_unsupported`; launcher `notifyError` maps the
  English sentinel and reuses `desktop.load_failed` for other
  load failures. Webamp starts in its built-in double-size mode when
  `webampHasRoomForDoubleSize()` finds at least 640x640 px in
  `vd-window-layer`; cramped desktops keep the classic 275 px size, and
  Webamp's own menu can still toggle the mode. `openApp('music-player')`
  loads the player styles through the app loader before starting the standalone
  player. `webamp-keyboard.js` binds names, focus and keyboard actions to
  the portal's controls, including all three main sliders. Dispose the player
  after its own close event so a second start has one portal and fresh bindings.
  Mirror expansion of its separate menu portal for clicks and keyboard
  navigation. Escape must return focus to the menu button.
  Keep the Webamp skin and vendored library unchanged. The separate
  launcher retains direct playback controls and help, with folder actions
  in the window menu. Verify `TestDesktopAuroraBrowser`,
  `TestDesktopMusicPlayerUsesLocalWebamp` and
  `TestDesktopMusicPlayerAccessibleControlsBrowser`.

## Local Contracts

### Texts and formats

- Webamp unsupported-browser errors use
  `desktop.winamp_unsupported`. `notifyError` maps the English
  sentinel `Webamp is not supported in this browser.` and the
  localized throw; other load failures reuse
  `desktop.load_failed`. Do not dump raw `err.message` there.
  Leave the Webamp skin unchanged.

### App theme bridge

- Webamp launcher chrome paints from `--vd-mat-canvas` with `--vd-theme-app-bg` as the fallback. The embedded Winamp player skin
  stays authentic and stays out of this bridge.

## Work Guidance

## Verification

## Child DOX Index

None.
