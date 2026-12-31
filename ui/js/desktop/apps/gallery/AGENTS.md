# Gallery

## Purpose

Browse AuraGo photos and videos, look at them in the lightbox and set wallpapers.

## Ownership

- Files in `ui/js/desktop/apps/`: `gallery*.js`, `planning-gallery-music.js`. Styles in `ui/css/`: `desktop-app-gallery.css`.
- `planning-gallery-music.js` - gallery entry, bundled in the main shell. Gallery empty-state
  load failures use `desktop.load_failed`.

## Local Contracts

- Keep both Gallery tab names visible in tiny windows, including with empty counts.
  The selected tab is the single Tab stop. Left, Right, Home and End move focus
  and selection together without scrolling the desktop.
- The Gallery is a lazy app. `module-loader.js` `DESKTOP_APP_ASSETS.gallery`
  loads `/css/desktop-app-gallery.css` and, in this order,
  `gallery-library.js` (`window.GalleryLibrary`: item model, tab filtering, detail rows, prefs
  `aurago.desktop.gallery.v1`, `TILE_SIZES`, `countLabel`, `kindLabel`), `gallery-view.js`
  (`window.GalleryView`: shell/card/section/info HTML), `gallery-wallpaper.js`
  (`window.GalleryWallpaper`: "set as desktop background" menu item and
  action), `gallery-menus.js`
  (`window.GalleryMenus`), `gallery-lightbox.js` (`window.GalleryLightbox`)
  and `gallery.js` (`window.GalleryApp.render(host, windowId, ctx)` /
  `dispose(windowId)`). Keep every module below the desktop JS line budget.
- `planning-gallery-music.js` only delegates: `renderGallery` builds the ctx via
  `galleryAppContext(context)` (`t`, `esc`, `api`, `iconMarkup`, `fmtBytes`,
  `notify`, `mediaPreviewURL`, `mediaDownloadURL`, `mediaPreviewKind`,
  `readonly`, `pageSize`, `animationsEnabled`, window-menu and context-menu
  callbacks, `confirmDialog`, `promptDialog`, `settingBool`, `desktopSound`,
  `openApp`, `downloadMediaPath`, `afterFileChange`, and the shell's
  `saveDesktopWallpaper`). `openMediaLightbox` is
  the shared image/video/audio viewer; `openMediaPreview` in
  `editor-filemenu.js` routes media there and keeps `openLegacyMediaPreview`
  for documents/iframes.
- Every window-menu and context-menu item must carry a stable `id` (`open`,
  `download`, `sort-<sort>`, `tab-photos`, ...). `normalizeWindowMenuItems`
  derives action keys from `id`, so items without one collide. Context menus
  do not render `checked`; `withCheckIcons` mirrors the checked state into the
  `check`/`square` icon.
- The image context menu offers `set-wallpaper` for a single image only and
  disables it on a read-only Desktop. It writes `file:<desktop path>` through
  `saveDesktopWallpaper`, so photos keep their `Photos/…` mount path and the
  backend resolves that mount as the wallpaper read root; a localized toast
  confirms the change. Verify `TestDesktopGalleryWallpaperContextMenuBrowser`
  and `TestCustomWallpaperReadsGalleryMediaMount`.
- Interaction: plain click opens the lightbox, Ctrl/Cmd-click, Shift-click,
  the tile checkbox or selection mode select; arrow keys/Home/End navigate,
  Space toggles, Enter opens, Delete deletes, Ctrl/Cmd-A selects, Escape clears.
  Lightbox (image viewer): arrow keys/PageUp/PageDown/Home/End navigate,
  `+`/`-`/`0`/`1` zoom, `R`/`Shift+R` rotate, `F` in lower case flips,
  `Shift+F` toggles fullscreen, `C` copies the image, `I` info, `D` download,
  `F2` rename, Delete deletes, Space toggles the slideshow, Escape closes;
  the bottom dock offers zoom, rotate, flip, fullscreen, copy and Edit in
  Pixel for images; the header keeps the prominent Edit in Pixel action.
  Chrome auto-hides via `is-idle`, and backdrop clicks within 450 ms of
  opening are ignored (tile double-click).
- Lightbox zoom, 1:1 and pan use untransformed fractional image layout dimensions; swap axes
  exactly once for 90°/270° rotation. Flipping preserves screen-axis dragging;
  resize reclamps pan. The zoom limit permits at least native size even beyond 8×
  fit; preserve exact 1:1 at fractional layout sizes. Verify `TestDesktopGalleryPanUsesLayoutSizeBrowser`.
  Cached and asynchronous image loads publish natural dimensions through the same handler.
- Readonly omits rename/delete controls and shows the readonly hint instead of
  rendering disabled buttons. There is no upload because media mounts are
  server-side read-only.
- `gallery-metadata.js` loads after `gallery-library.js` and before the view.
  Descriptions/tags use the media registry via `/api/desktop/gallery/metadata`;
  category keyword rules use the validated `gallery.categories` Desktop setting.
  Keep optimistic version checks, rooted image reads, admin-only explicit vision,
  vision budget accounting and Desktop revocation gates. Analyze all snapshots
  the complete Photos library (not the filtered grid), warns above 20 photos,
  runs sequentially and cancels on Stop/disposal/revocation. Preserve prompts,
  source tags and unsaved editor drafts. Verify `TestGalleryMetadataBrowser`,
  `TestDesktopGallery*`, `TestGallery*` and all 16 locales.
- Width/height/duration are derived client-side from loaded `<img>`/`<video>`
  elements; `FileEntry` carries none. Live refresh listens to `desktop_changed`
  SSE payload paths, polls every 45 s and reloads on `visibilitychange`.
- Count strings use the `_one` singular convention through
  `GalleryLibrary.countLabel(t, key, count, vars)`:
  `desktop.gallery_item_count(_one)`, `desktop.gallery_status_summary(_one)`
  with `{{size}}`, `desktop.gallery_status_results(_one)` and
  `desktop.gallery_delete_failed(_one)`. Keep all `desktop.gallery_*` keys in
  every `ui/lang/desktop/*.json`.
- The `.vd-lightbox-close` rules in `css/desktop-modals.css` and the Fruity
  override in `css/desktop-base.css` belong to the chat image viewer and stay
  scoped to `.vd-lightbox-content`. The Gallery header reuses the button class
  in `.vd-lightbox-actions`; unscoped, the rule lifts it out of the row and
  clips it at the viewport edge. Verify
  `TestDesktopGalleryLightboxCloseStaysInsideTheHeaderRow` and
  `TestDesktopGalleryLightboxCloseButtonStaysInTheHeaderRowBrowser`.
- `.vd-gallery [hidden]` / `.vd-lightbox [hidden]` force `display: none`
  because author display rules otherwise beat the UA hidden default. Broken
  tiles (`.is-broken`) hide media, play glyph and badge.
- Gallery
  errors use translated messages.

### App theme bridge

- Gallery thumbnails (`.vd-gallery-thumb`), the info-panel preview
  (`.vd-gallery-info-preview`) and the lightbox stage (`.vd-lightbox-stage`)
  may stay dark for media contrast; card chrome, toolbar, info panel and the
  lightbox bar follow theme.

## Work Guidance

## Verification

- Verify with `go test ./ui -run 'Gallery|WindowMenu|ContextMenu'` and
  `go test ./internal/desktop -run RecursiveCacheInvalidated` (recursive list
  cache invalidation after desktop mutations). See
  `documentation/desktop-gallery.md` for the user-facing description.

## Child DOX Index

None.
