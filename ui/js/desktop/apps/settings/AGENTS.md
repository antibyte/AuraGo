# Settings

## Purpose

Inspect and change the virtual desktop settings.

## Ownership

- Files in `ui/js/desktop/apps/`: `settings.js`. Styles in `ui/css/`: `desktop-app-settings.css`.

## Local Contracts

- Settings app section `sound` exposes master toggle, theme cards with preview,
  volume range, the category switches with a preview button on each row, and the
  start sound and click feedback switches. Keep `desktop.settings_sound_*` (including
  `_interface`, `_startup` and `_preview_category`, which takes `{{name}}`) in all 16
  desktop locales. Saving `sound.volume` must not rebuild the Settings pane
  (that resets scroll). Other setting saves restore `.vd-settings-pane` scroll.
  `sound-symbolic` maps to the speaker mini icon; theme-SVG fallbacks use a
  currentColor mask so they are not black on dark chrome.
- `settings.js` implements the Settings app, a virtual desktop configuration
  panel with sidebar navigation, search scoped to the active category, hamburger menu on mobile,
  and full desktop shell re-render on changes (icons, widgets, start menu,
  start button). A closed mobile sidebar is hidden from rendering and keyboard
  focus; translating it beyond the window is insufficient. Its open state is
  announced by the hamburger, and Escape closes the mobile sidebar and restores
  focus to its toggle. Position the mobile sidebar and backdrop within the app
  content so the window titlebar cannot cover the first category. Opening the
  sidebar focuses the first visible and enabled category, skipping hidden catalog
  entries. Reduced motion must not defer visibility on the navigation list
  while focus enters the sidebar. On narrowing, preserve focus inside the
  sidebar until the viewport listener transfers it to the toggle. Verify
  repeated width changes with `TestDesktopSettingsMobileSidebarBrowser` and the real shell path with
  `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_SETTINGS_SIDEBAR_FOCUS=1 go test -p 2 -count=1 ./ui -run '^TestDesktopAuroraBrowser$'`.
  Loaded lazily
  by `module-loader.js`. Exposes
  `window.SettingsApp`. Descriptors come from `core/settings-catalog-runtime.js`, also used by shell
  search. A `{category, settingKey}` launch focuses the exact setting row.
  Writes use the shell's serialized `saveDesktopPreference`; read-only controls
  remain disabled. Default-app choices use the same candidates as Open With,
  show unavailable stored mappings and support explicit reset.
  Search shows its current category, live match count and a reset action while
  leaving category navigation available. Keep search feedback translated in
  all 16 locales. Info and editable rows share inset spacing; bounded
  control columns must not let long provider/model names squeeze their labels.
  Keep full workspace paths wrappable and Info values at normal text weight.
  The theme picker is a card grid (`renderDesktopThemes`, `data-desktop-theme`)
  built from the `DESKTOP_THEMES` registry. A pick atomically saves the theme,
  matching icon family, wallpaper for all spaces (clearing per-space overrides),
  enabled theme cursors and matching sound bank in one settings PUT. Sound and
  motion master switches remain unchanged. A failed save preserves the complete
  previous selection. Later individual customizations survive reloads.
  Verify `TestDesktopExperienceThemeAtomicSelectionBrowser`.
  The Appearance and Sound galleries use separate native select and audition buttons.
  Keep previews available read-only, let arrows move focus without saving, and stop
  playback on Escape, collapse, navigation and disposal. A volume-only save updates
  the range in place. Verify `TestDesktopPresetGalleriesBrowser` in wide and compact layouts.
  The light/dark row (`appearance.fruity_mode`)
  shows only for themes with `schemeSetting`, and the accent row only for
  `accent: 'user'`. Verify `TestDesktopThemeSweepBrowser`.

## Work Guidance

## Verification

## Child DOX Index

None.
