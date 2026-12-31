# Noisemaker

## Purpose

Create AI-generated songs: ideas, styles, lyrics and covers.

## Ownership

- Files in `ui/js/desktop/apps/`: `noisemaker*.js`. Styles in `ui/css/`: `desktop-app-noisemaker.css`.
- Related guides: `internal/acestep/AGENTS.md`.
- `noisemaker.js` — Noisemaker shell (`window.NoisemakerApp = { render, dispose }`):
  workbench layout (create pane | splitter | library, player bar), prefs in
  `aurago.desktop.noisemaker.prefs`, API calls to `/api/desktop/noisemaker/*`
  (state, enhance, generate, tracks, PATCH/DELETE tracks/{id}), window +
  context menus, compact mode (< 860 px). Loads after the four sub-modules
  below (see `module-loader.js`). The shell is the only module that talks to
  the network; it must call only `/api/desktop/noisemaker/*` and never
  receives provider credentials. Give each deliberate submission a fresh
  128-bit hexadecimal `X-AuraGo-Generation-ID`. Never auto-retry a generation.
  Cancel only the active generation request when the user stops a song.
  Capability gating (music disabled, no LLM,
  no cover AI, lyrics unsupported) is driven by `/api/desktop/noisemaker/state`;
  a disabled integration renders the onboarding card instead of the workbench.
  A failed state request renders a retryable connection error, never setup;
  background refresh failures preserve the current capabilities and workbench.
  Tracks are server-paginated (`limit`/`offset`/`q`/`favorites=1`, newest
  first); favorites are the `favorite` media tag toggled via PATCH. HTTP 200
  `{status:error}` track pages throw and leave the current list in place; toasts
  use the server message or `desktop.noisemaker_error_unknown` (never on
  `AbortError`). `needmore` runs `continueQueue`: enqueue remaining loaded
  tracks via `queueHas` (library order), else wait for a library load that is
  already running (`tracksInFlight`) and re-check, else fetch the next page;
  `cancelPendingAutoplay` only when nothing more can arrive. Toasts go through
  the shell's `toast()` helper, which builds the `{ title, message, type,
  appId }` payload `showDesktopNotification` expects. Compact windows (`is-compact`, < 860 px) apply the same narrow
  player, list-row and Now-Playing rules as the 720 px viewport fallback.
  In grid view keep all available card actions visible and inside each card.
  Wrap the instrumental tag independently. Verify the card and list layouts
  with `TestDesktopNoisemakerAuditBrowser`.
  Volume `change` events still save prefs; the menubar rebuilds only when
  shuffle, repeat, visualizer or muted change. Visible UI strings use
  `desktop.noisemaker_*` keys plus `desktop.app_noisemaker` in all
  `ui/lang/desktop/*.json` files.
- `noisemaker-menus.js` — `window.NoisemakerMenus = { windowMenus(m),
  trackContextItems(m, track), libraryContextItems(m), withCheckIcons }`;
  pure builders over a model `{ t, tFull, readonly, s, actions }`.
  `t(key, params, fallback)` expects full keys (`desktop.noisemaker_*`),
  `tFull` is an alias; all five modules pass full keys so the static i18n key
  lint covers them.
- `noisemaker-library.js` — `window.NoisemakerLibrary = { create(deps),
  formatDuration, formatDate }`; grid/list views, favorites filter, search,
  multi-select, load-more; emits `play, enqueue, favorite, delete, template,
  download, contextmenu, create, loadmore, search, filter, view, selection`.
- `noisemaker-player.js` — `window.NoisemakerPlayer = { create(deps) }`; single
  `<audio>`, queue with shuffle/repeat/autoplay, Web-Audio visualizer,
  Now-Playing view; exposes `queueHas` and `cancelPendingAutoplay`;
  `pendingAutoplay` clears on play/setQueue/clearQueue/stopAudio. Volume slider
  `input` updates audio/UI only; `change` and mute emit prefs. Visualizer
  availability is queryable at mount; Now Playing shares `.is-viz-off`.
  Emits `state, change, favorite, delete, template, download, expand,
  needmore, error, visualizer-unavailable`.
- `noisemaker-create.js` — `window.NoisemakerCreate = { create(deps), PRESETS }`;
  Simple/Custom modes, genre presets, AI enhance, local music controls,
  progress + result card; the root carries the current mode as
  `data-nm-create-mode`; the segment buttons carry
  `data-nm-mode="simple|custom"`. Emits `generate, change, mode, play-result,
  show-in-library, new-song`.
  Read-only mode blocks generation and enhancement at both UI and action entry
  points. Validate retained local controls in both modes; show the cover toggle
  in both modes and required lyrics when the local model has no language model.
  Flash requires lyrics or instrumental and 10–120 seconds even before the
  first profile exists. Show duration in both modes for Flash. Start with
  30 seconds and preserve explicit edits on refresh and mode changes. Show
  local song duration and compute limit under Create or in active progress,
  never the cloud estimate. A recovered completed song is a normal success.
  Allow demand start in standby. Keep the visible
  [ACE Music](https://acemusic.ai) link in the header for Flash generation and
  playback, including compact mode. Verify `TestLocalMusicNoisemakerBrowser`.
  Enhancement results may only replace the unchanged field of the latest
  request. Only the dice action may use a labelled, undoable local idea
  after `ai_failed`, `ai_timeout` or `ai_unreadable`. Preserve the chosen style.
  Never substitute on cancellation, permission or budget errors, or submit
  the idea for music generation. `TestDesktopNoisemakerAuditBrowser` covers these flows and compact
  list geometry in Standard and Fruity themes.
- `noisemaker-menus.js` - Noisemaker window/context menu builders. Exposes
  `window.NoisemakerMenus`; pure builders over `{ t, tFull, readonly, s,
  actions }`. Loads before `noisemaker.js`.
- `noisemaker-library.js` - Noisemaker library grid/list, favorites, search,
  multi-select and pagination. Exposes
  `window.NoisemakerLibrary { create, formatDuration, formatDate }`.
- `noisemaker-player.js` - Noisemaker player bar, queue, visualizer and Now
  Playing view. Exposes `window.NoisemakerPlayer { create }`.
- `noisemaker-create.js` - Noisemaker song creation (Simple/Custom modes,
  presets, ACE-Step controls). Exposes
  `window.NoisemakerCreate { create, PRESETS }`.
- `noisemaker.js` - Noisemaker workbench shell orchestrating create pane,
  library and player. Exposes `window.NoisemakerApp { render, dispose }`;
  loads after the four sub-modules.

## Local Contracts

### App theme bridge

- Noisemaker primary actions (create, play, brand mark) use the theme
  material primary (`--vd-mat-primary` with its text, border and shadow).
  Genre stripes and the favorite mark use theme semantic colours and
  `--vd-mat-accent-2`. Chrome, library cards and the player bar use `--nm-*`
  aliases mapped to `--vd-theme-*` and `--vd-mat-*`. Cover play overlays may stay dark.

### Texts and formats

- Keep Noisemaker duration formatting unchanged.

## Work Guidance

## Verification

## Child DOX Index

None.
