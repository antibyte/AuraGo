# RTL-SDR

## Purpose

Live analog and DAB+ radio, scheduled recordings and speech transcripts.

## Ownership

- Files in `ui/js/desktop/apps/`: `rtl-sdr*.js`. Styles in `ui/css/`: `desktop-app-rtl-sdr.css`.
- Related guides: `internal/rtlsdr/AGENTS.md`.

## Local Contracts

- `rtl-sdr-runtime.js`, `rtl-sdr-panel.js`, `rtl-sdr-scope.js` and `rtl-sdr.js`
  load in that order. `rtl-sdr.js` resolves local `t('key')` calls under
  `rtlSdr.`; the built-in app name uses `desktop.app_rtl_sdr`. Keep both in all
  16 desktop locales. The panel and scope modules receive translated text and
  never call `t()` themselves; the static i18n checker resolves the app-local
  prefix for `t` in `rtl-sdr.js` and `tr` in `rtl-sdr-runtime.js`.
- The receive view is a graphite receiver front panel: station memory, display
  (status indicators, seven-segment frequency, station text, signal meter, band
  scope with waterfall), tuning column and key strip. It fits the default
  1000x760 window without scrolling; narrower windows stack the sections and
  scroll. Recordings, schedules and receiver setup are views of the same chassis.
- Keep the photographic graphite finish in `desktop-app-rtl-sdr.css`. The
  local WebP parts and USB receiver illustration under `ui/img/rtl-sdr/` use
  original ImageGen artwork. Keep the dial's reflected light fixed while its grip and
  index follow `--sdr-angle`. The grille uses spare station space only.
  Glass and hardware layers must not intercept input or paint signal data.
  On phones, keep the full frequency field, step selector and all mode keys
  reachable without horizontal scrolling.
- `s.tuning` is the single source of the pending tuning. Every control commits
  into it and `controls()` repaints all widgets. Mode keys and AGC/stereo are
  native radio/checkbox inputs, the four small knobs wrap native range inputs,
  and the gain knob steps through the tuner's reported gain list by index.
  A manual frequency or mode change drops the station label.
- Frequency digits are created once and repainted, so focus survives tuning.
  They accept wheel, arrow keys and typed digits. While the panel itself
  scrolls, the wheel only turns the control that has focus. The waterfall keeps
  its history across view changes and shifts old rows with the tuned frequency.
- The singleton runtime owns the desktop mini control. Windows report their
  visibility through `RTLSDRRuntime.present(id, visible)`; the mini control
  shows only while listening without a visible receiver window.
- Renew the lease independently of state polling delays. Retry one transient
  failure on the next poll. Ignore stale responses after retuning or stopping,
  release abandoned leases and send a keepalive Stop on page exit.

### App theme bridge

- RTL-SDR owns a theme-independent graphite receiver skin scoped under
  `.sdr-app` with local `--sdr-*` tokens and its own label/display faces. Keep
  all `.sdr-*` out of the theme bridge; the shell window chrome stays native.

## Work Guidance

## Verification

- Verify with `TestRTLSDRRuntimeHeartbeat`, `TestRTLSDRTranslations`,
  `TestFrontend_StaticI18nKeysExistInEnglishBundle` and the opt-in
  `TestRTLSDRDesktopBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`). Its
  `AURAGO_RTLSDR_SCREENSHOT` path also receives `-fruity` and `-compact` views.

## Child DOX Index

None.
