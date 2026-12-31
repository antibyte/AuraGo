# Radio

## Purpose

Stream popular internet radio stations by category and search.

## Ownership

- Files in `ui/js/desktop/apps/`: `radio.js`. Styles in `ui/css/`: `radio.css`.
- `radio.js` - Station browser and player. Click counts use
  `desktop.radio_compact_thousands` and `desktop.radio_compact_millions`.
  MediaSession title fallback uses `desktop.app_radio`; album uses
  `desktop.radio_album`. Catalog HTTP throws the sentinel
  `Radio Browser HTTP` without a status; `loadActive` and
  `searchStations` show `desktop.radio_catalog_error`. Playback
  `play()` and the player toggle show `desktop.radio_error` only
  and must not dump `err.message`. Radio `t` stays key-only.
  Exposes `window.RadioApp`.

## Local Contracts

### Texts and formats

- Radio station click counts use `desktop.radio_compact_thousands` and
  `desktop.radio_compact_millions` with `{{count}}`. MediaSession title
  fallback uses `desktop.app_radio`; album uses `desktop.radio_album`.
  Pass `t` into `updateMediaSession`. Radio `t` stays key-only;
  interpolate via `.replace`. Do not hardcode `K`/`M`, `Radio`, or
  `AuraGo Radio` there.
- Radio catalog HTTP throws the sentinel `Radio Browser HTTP`
  without a status. `loadActive` and `searchStations` show
  `desktop.radio_catalog_error`. Playback `play()` shows
  `desktop.radio_error` only, including the player toggle.
  Radio `t` stays key-only. Do not dump `err.message` in those
  catalog catches or the play catches.

### App theme bridge

- Radio keeps its compact 1980s stereo boombox independent of Desktop themes.
  Scope chrome to `.vd-window[data-app-id="radio"]` and retain shell menus and
  resize handlers. `radio.css` positions the speakers, cassette and spindles
  from the three-panel 3:1 `ui/img/radio/boombox.webp` (original ImageGen art).
  Keep presets and the narrow-window picker in sync, including empty favorites.
  Tuning only selects. Before the first stream, Play and Favorite act on the
  previewed station. Afterward they follow the current stream and pressing
  the tuner activates a selection. Late catalog/stream results and disposal
  must not resume playback. Animate reels and decorative meters only during
  playback and honor reduced motion. Verify `TestDesktopRadioBrowser` at
  360 × 540 and check six visible stations at the 960 × 660 default.

## Work Guidance

## Verification

- `go test ./ui/ -run TestDesktopRadioCompactI18n`
- `go test ./ui/ -run TestDesktopRadioMediaSessionI18n`

## Child DOX Index

None.
