# Retro Games

## Purpose

Play classic DOS, arcade, console and home-computer games from archive.org in a window.

## Ownership

- Files in `ui/js/desktop/apps/`: `retro-games*.js`. Styles in `ui/css/`: `desktop-app-retro-games.css`, `desktop-app-retro-games-cabinet.css`.
- Related guides: `internal/retrogames/AGENTS.md`.

## Local Contracts

- Scripts, in load order (the `'retro-games'` entry in `module-loader.js`): `retro-games-views.js`
  (DOM builders of the hall), `retro-games-sfx.js` (hall sounds), `retro-games-attract.js` (attract
  monitor), `retro-games-player.js` (cabinet DOM and player) and `retro-games.js` (wiring and state).
  Stylesheets, in order: `desktop-app-retro-games.css` (shared base: tokens, platform and view colours,
  `.rg-btn`, `.rg-led`, focus ring; plus the hall) and `desktop-app-retro-games-cabinet.css` (everything
  inside `.rg-cabinet`, and `.rg-overlay`). The builtin `retro-games` app ("Retro Games", icon `arcade` →
  `run`, category `games`) requires the `retro_games` capability. Strings are `desktop.app_retro_games`
  and 89 `desktop.retro_games_*` keys in all sixteen locales.
- The app owns a scoped dark skin (`.rg-*`, arcade hall + cabinet player) that is identical under
  Standard and Fruity; fonts are the bundled Press Start 2P and Px437 IBM VGA ("Retro Games VGA").
  Scanlines exist only on the card tubes (`.rg-thumb::after`); there is no app-wide scanline layer.
  A list request sets `is-loading` on `.rg-app` until that response paints: with no results yet it
  shows `aria-hidden` unlit skeleton cabinets (`.rg-skeleton-grid`, `.rg-skeleton`, no `rg-card`
  class), while keeping old results it shows the thin `.rg-progressbar`
  under the head; a stale Load more is hidden. An empty All view before the index
  exists uses the index-updating/-empty message, not "no results". A failed list
  shows its message plus `Try again` (`.rg-retry`), restoring focus to the first
  card. Escape in the search clears a query. Arrow, Home and End movement in
  the grid scrolls the next card into view. The back label shrinks before the
  cabinet marquee overflows.
- No `innerHTML` in the five files: archive.org titles and makers reach the DOM
  only via `textContent`/attributes. Thumbnails load from
  `https://archive.org/services/img/<id>` with `referrerpolicy="no-referrer"`.
  Cards show the platform glyph on the thumbnail, the archive.org creator when
  present and the warning badge `.rg-thumb-broken` for games marked as not starting (every card holds it; CSS shows it only under `.rg-card.is-broken`; the platform
  badge is hidden while the missing-thumbnail glyph is shown). A game that is no
  longer on archive.org (`.is-unavailable`) gets the `.rg-card-note` paper note.
  Coarse pointers see the play affordance without hover.
- Hall DOM (`shell(t)`): `.rg-app[data-view]` carries the view colour and the root
  states `is-loading` and `is-disabled`. `header.rg-sign` holds `.rg-logo`, and
  `.rg-sign-board` holds `.rg-led.rg-readout` (`hidden` while the index size is 0,
  single-game labels use the unpadded total for the sign, results and dated index)
  and `button.rg-sfx`. `aside.rg-side` holds `nav.rg-nav` (`.rg-nav-item[data-view]`,
  `aria-current="page"` on the active one), `.rg-chips.rg-platforms` and
  `.rg-chips.rg-systems` (`.rg-chip` with `data-platform` or `data-system`,
  `aria-pressed`), and `.rg-index`. `section.rg-main` holds `.rg-head`, `.rg-banner`,
  `h2.rg-section-title`, `.rg-scroll` (`.rg-attract`, `.rg-grid`, `.rg-empty`,
  `.rg-retry`, `.rg-more`) and `.rg-floor` (`.rg-coin`, `.rg-credit`). The credit is
  static `CREDIT 00`. The sign's `.rg-sfx` is `hidden` when `sfx.available()` is
  false; its `aria-label` names the action, it has no `aria-pressed`, and it gets
  `.is-off` while muted. `renderSfxButton` writes only changed values and runs again on `pointerenter` and `focusin` of the root, because `window.DesktopSounds` has no change event, so a changed desktop sound setting shows up while the window is open.
- Cards (`card(t, game, options)`): `.rg-card[data-id][data-platform]` (role
  `listitem`) holds `button.rg-card-play` (`.rg-card-marquee > .rg-card-title`,
  `.rg-thumb`, `.rg-card-info`, `.rg-card-deck`) and the favourite `button.rg-card-fav`
  (`aria-pressed`). `.is-broken` marks a game as not starting; `.is-unavailable` adds
  the note.
- Attract monitor (`window.RetroGamesAttract.create({ t, sfx, onPlay })` returns
  `{ root, setGames(list), setPaused(on), dispose() }`): `root` is `.rg-attract[data-platform]`,
  hidden without games. The app calls `setGames` with the Hall of Fame list in the hall view
  and with `[]` only outside the hall (`reloadList`), so the monitor keeps its games while a hall list
  reloads. A list with the same identifiers keeps its position. A new list keeps the game on the tube
  when that game is still in it (no channel switch, no new random pick); otherwise it starts at a random
  game. `.rg-attract-play` (`aria-label` = play title) calls `onPlay(game)`.
  `.rg-attract-next` plays `sfx.play('blip')` and advances. The tube is a `.rg-thumb` with
  `.rg-attract-tube`, so `.rg-thumb` rules reach it too. The game changes every 8 s
  (`ROTATE_MS`) unless `setPaused` is on (the app sets it while a game runs), the pointer
  is over it or focus is inside it (read live with `:hover` and `document.activeElement`, no sticky
  flags), the page is hidden, there are fewer than two games, reduced motion is
  on or `data-animations="false"`. A change adds `.is-switching` for 180 ms. `setPaused(false)`
  re-arms the timer, `pointerleave` and `focusout` re-arm it too, and `dispose` clears both timers
  and removes the node.
- Hall sounds (`window.RetroGamesSfx.create()` returns `{ play(name), muted(), setMuted(on),
  available(), dispose() }`): the names are `coin`, `tab`, `blip`, `fav_on`, `fav_off`, `back`,
  `power` and `deny`, each a short oscillator recipe. `available()` is true only when
  `window.DesktopSounds.inspect().enabled === true`. `muted()` reads `localStorage` key
  `aurago.retroGames.sfxMuted` (`'1'` = muted; a memory fallback when storage is blocked). The
  `AudioContext` is made on the first `play`, with one master gain connected once (`play` only sets its
  level), and only where `navigator.userActivation.hasBeenActive` is not `false` (sticky activation, not
  `isActive`); `dispose` closes it. `play` is silent while the page is hidden, muted or when
  the desktop sounds are off. The app plays `coin` on a game start, `deny` with every notice,
  and the player plays `power` on each start. Nothing plays on hover.
- Cabinet DOM (`window.RetroGamesPlayer.mount(stage, game, options)` returns
  `{ setFavorite, setBroken, destroy }`; options `t`, `sfx`, `favorite`, `broken`, `onBack`,
  `onFavorite`, `onBroken`, `onMarkBroken`, `onExternal`, `stallMs` for tests): `.rg-cabinet[data-platform]`
  holds `header.rg-marquee` (`button.rg-btn.rg-back`, `.rg-marquee-title` with `.rg-marquee-name` and
  `.rg-marquee-meta`, and `.rg-led.rg-marquee-credit` reading `CREDIT 01`), `.rg-bezel` (the named size
  container, with `.rg-bezel-art.is-left|is-right` carrying `data-glyph`, and `.rg-screen` holding
  `iframe.rg-frame` and `.rg-overlay`), and `footer.rg-panel` (`.rg-stick`, `.rg-keys`, `.rg-plate`).
  `.rg-keys` holds six `span.rg-key.is-<name>` items, each with a `button.rg-btn` (`rg-player-fav`,
  `rg-player-broken`, `rg-mute`, `rg-restart`, `rg-full`, `rg-external`) and an `aria-hidden`
  `span.rg-key-cap` caption. Tab order: Back, the frame, the hint buttons while the strip shows
  them, then the keys. `start()` sets `is-booting` on `.rg-screen` every time and `animationend`
  removes it.
- Named containers: `rg-app` (`inline-size`, on `.rg-app`; the narrow layout is below 720 px) and
  `rg-bezel` (`size`, on `.rg-bezel`; the side art shows at `min-aspect-ratio: 15/8` with
  `min-height: 380px`).
- Narrow cabinet keys: below 720 px of `rg-app` the six keys are 58 px cells (`flex: 0 1 58px`, 2 px gap).
  The plain `(pointer: coarse)` rule sets 78 px later in the sheet, so a nested
  `@container rg-app (max-width: 720px) { @media (pointer: coarse) { … } }` block repeats 58 px. Touch
  buttons stay 44 px.
- Control sprites: the round keys (`.rg-key .rg-btn`, `.rg-sfx`, `.rg-chip-lamp`, `.rg-card-dot`, `.rg-card-fav`,
  `.rg-attract-next`) and the two joysticks (`.rg-stick`, `.rg-card-stick`) are pictures, not CSS gradients.
  Sheets: `ui/img/retro-games/keys.webp` (1408x384, 11 columns x 3 rows of 128 px cells) and
  `ui/img/retro-games/stick.webp` (800x160, 5 cells of 160 px). Tokens on `.rg-app` (`desktop-app-retro-games.css`):
  `--rg-keys-img`, `--rg-stick-img`, `--rg-spr: 8` (yellow). Platform rules set `--rg-spr` next to `--rg-hue`;
  the six cabinet keys set `--rg-spr` 0..5 (`desktop-app-retro-games-cabinet.css`, `.is-fav` 0 to `.is-external` 5).
- keys.webp column (`--rg-spr`): 0 pink, 1 amber, 2 cyan, 3 white, 4 green, 5 violet, 6 red, 7 orange, 8 yellow,
  9 periwinkle, 10 ice. Row (`--rg-row`): 0 released and lit, 1 pressed and lit, 2 released with the lamp off
  (off or not selected). New colours are appended as columns. The `1100% 300%` size and the `* 10%` step assume
  11 x 3, so change them together with the sheet.
- The sprite is the host's `::before` (`inset: -5%`, `z-index: -1`, host `isolation: isolate`); the glyph stays HTML
  text above it. Rows: `.rg-key .rg-btn` 0, toggles off (`rg-player-fav`, `rg-player-broken`, `rg-mute.is-muted`) 2,
  `.rg-full[aria-pressed="true"]` 1; `.rg-sfx` 0, `.is-off` 2; `.rg-chip-lamp` 2, pressed chip 0; `.rg-card-fav` 2,
  `aria-pressed="true"` 0; `.rg-card-dot` 0; `.rg-attract-next` always 2. Any `:active` sets row 1. A press only
  drops the glyph 2 px (`padding-top: 2px`); the control does not move.
- Joystick frames (`stick.webp`, `background-position-x: n * 25%`): 0 tilt left 25 deg, 1 left 12, 2 upright, 3 right 12,
  4 right 25. The dust washer is at the same place in every frame. `rg-stick-wiggle` (cabinet, 0.9 s, once while
  `.rg-screen.is-booting` is set and on hover) and `rg-stick-nudge` (card deck, 0.45 s, once on card hover or focus)
  step through the frames. Both are off for `prefers-reduced-motion` and `.desktop-body[data-animations="false"]`.
  The cabinet joystick is hidden below 720 px.
- Art: the masters `assets/retro-games-art/key-master.png` and `stick-strip.png` (transparent, Codex CLI image tool;
  prompts in `*.prompt.txt`). `python scripts/build_retro_games_sprites.py` (Pillow) rebuilds both sheets;
  `--preview <dir>` writes preview PNGs. All 11 colours come from the one red key master by hue rotation, so they share the same shape.
- Traps for changes in this area:
  - The attract monitor never carries `rg-card*` classes. It sits before the grid, and the
    tests and the app take the first match of `.rg-card-play` and `.rg-card-fav`.
  - The cabinet sheet holds exactly one rule with the selector `.rg-overlay`, and the strip never
    takes pointer events (a static test parses this).
  - The mute button of the game keeps its exact text content (`🔊` or `🔇`) and has no
    `aria-pressed`. Key captions live outside the buttons (`span.rg-key-cap`, `aria-hidden`), so
    a caption never changes a button's name.
  - Every surface that carries measured text needs an opaque `background-color`. The browser test
    measures contrast against it; a gradient alone does not count.
  - Neither sheet may use `--vd-mat-*` tokens. Both are on the exemption list of
    `ui/desktop_app_materials_test.go`.
  - Animations stop under `prefers-reduced-motion: reduce` and `.desktop-body[data-animations="false"]`.
    The power-on layer (`.rg-screen::after`) has `opacity: 0` at rest and runs only while `is-booting`
    is set. Under those settings its animation is `none`, so `animationend` never fires and the class
    stays until the next start. The layer stays invisible either way.
  - Unnamed `@container` queries inside the bezel would measure the bezel, so always name the
    container (`rg-app`, `rg-bezel`).
  - A pixel-font label with TRANSLATED text uses `var(--rg-pixel-text)` at `calc(Npx * var(--rg-pixel-scale))`.
    Press Start 2P has Latin-1 only, so under `:lang()` cs, pl, el, hi, ja and zh (rule in the `.rg-app`
    token block) the text falls back to the VGA stack at 1.5x. Fixed Latin text (logo, `CREDIT 00` /
    `CREDIT 01`, glyph plates, the cabinet marquee title) stays on `var(--rg-pixel)`.
  - Both `GLYPHS` maps (views and player) are built on `Object.create(null)`, so a lookup by an unknown
    key never reaches `Object.prototype`.
- The emulator frame is AuraGo's own player page, never archive.org's `/embed/` page (that one starts
  every emulator muted, is cut off in a small frame and fires `load` long before the emulator runs). Its
  URL is `PLAYER_BASE + encodeURIComponent(id)` plus `&muted=0|1&sound=<label>` (`playerURL(id, muted,
  soundLabel)`; the label is `desktop.retro_games_click_for_sound`, rendered by the page as text), with
  exactly `sandbox="allow-scripts allow-pointer-lock"` and `allow="fullscreen; gamepad; autoplay"` (no
  clipboard, popups, forms or top navigation). The page (`internal/server/retro_games_player.go`) runs
  archive.org's Emularity loader. Without `allow-same-origin` (the page's CSP carries the same sandbox) the
  frame has an opaque origin: archive.org's code cannot read AuraGo cookies, storage, DOM or APIs and can
  only talk to archive.org hosts. Never add `allow-same-origin`, `allow-top-navigation` or `allow-popups`,
  and never point the frame at anything but the player route or `about:blank`. Back and window close
  (`dispose`) point the frame at `about:blank` and remove it. The player mount is the only place that
  frames it; the "open on archive.org" button still opens `https://archive.org/details/<id>` in a new tab.
- Message protocol (`{ rg: 1, ... }` both ways, `postMessage` with target `'*'` because the origin is
  opaque). Page -> app: `{ type: 'state', state: 'loading' | 'running' | 'failed' }` and
  `{ type: 'audio', blocked: boolean }` (the page shows its own click-for-sound pill; the app ignores it).
  App -> page: `{ type: 'mute', muted: boolean }` (the page also accepts `{ type: 'focus' }`; the app does
  not send it). `mount` registers exactly one `message` listener and `destroy` removes it. It accepts
  only `event.source === frame.contentWindow` with `data.rg === 1`, and then only `PLAYER_STATES`
  (`loading`/`running`/`failed`) and a boolean `blocked`: archive.org's code runs in the same realm as the
  page and can post any `{ rg: 1 }` message, so the content is untrusted, nothing from it is rendered or
  logged, and a flood or out-of-order states must change nothing. `phase` enforces that: `idle` -> `loading`
  (counted once) -> `running`; `failed` ends it from `idle` or `loading` (a script that cannot load fails
  the page before it reports `loading`) and is final until the next start; after `running` it is ignored,
  because a game that ran never shows "could not be started".
- Every start (mount and each restart) builds a FRESH iframe (`makeFrame()`, `start()`) and replaces the
  old element. Re-navigating the same iframe (`about:blank`, then the player URL) does not stop the old
  document: it stays alive and keeps posting until the new response commits, and its messages pass
  `event.source === frame.contentWindow` because the window object is the same (measured: dozens of stale
  messages up to ~300 ms after the restart, a stale `failed` then stuck over the running game). A removed
  iframe's window no longer matches `frame.contentWindow`, so what it still had queued is dropped. Never
  restart by changing the `src` of the existing frame; `destroy()` still unloads (`about:blank`, remove).
- States drive one bottom strip (`.rg-overlay`, `pointer-events: none`, only the hint buttons opt back
  in, so the game stays clickable): the loading bar (`desktop.retro_games_player_loading`) from mount
  until `running`; `failed` or no `running` within `STALL_MS` = 60 s show the hint with restart, open on
  archive.org and mark as not starting plus `desktop.retro_games_player_failed` or
  `desktop.retro_games_player_stalled` (a late `running` retires the stall hint). The strip is
  `aria-busy` while loading and carries `data-state="failed"|"stalled"` for its colour. The frame's
  `load` event and window focus/blur say nothing about the emulator and are not used.
  `mount(..., { stallMs })` shortens the delay for tests only; they wrap `RetroGamesPlayer.mount`.
- The fullscreen button reflects the active fullscreen state through `aria-pressed` (updated on
  `fullscreenchange` and removed with the mount), not a mute-style persistent class.
- Sound: the mute button (🔊/🔇) is the third of the six keys on the control panel, captioned
  `desktop.retro_games_cap_sound`. Its label (`aria-label` and `title`) names
  what a click does: `desktop.retro_games_sound_off` while sound plays, `desktop.retro_games_sound_on`
  while muted. It has NO `aria-pressed` (a pressed button labelled "Sound on" reads as the opposite); the
  icon and the `.is-muted` class show the state. The choice is kept in
  `localStorage` key `aurago.retroGames.muted` (read and write in try/catch; blocked storage means sound
  on), goes into the player URL (`muted=1`, also after a restart) and is posted to the running page on
  click. A click before the page listens is repeated once the page reports `loading` (`urlMuted`).
- The keyboard belongs to the game: `mount` focuses the frame (never Back), and restart, fullscreen,
  favorite, broken, mute and the hint's restart/mark-broken buttons return the focus to it through
  `focusFrame()` (the external link opens a tab and leaves it); the page moves it on to its canvas. Our
  buttons stay in the tab order.
- Launch argument `game` (validated `^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$`) opens the
  player directly: `openApp('retro-games', { game })`, the existing-window hook
  `RetroGamesApp.open`, and the `open_app` desktop event (agent tool `retro_games`).
- Refused library changes get their own notice through `ERROR_NOTICES` in `handleError`:
  409 `library_full` -> `desktop.retro_games_library_full`, 403 `desktop_readonly` ->
  `desktop.retro_games_readonly` (favorites, broken markers and the sync button). A failed
  toggle reverts, shows the notice and reloads the library and the current list. Recording a
  play never shows `desktop_readonly` (the game still runs).
- `showDisabled` keeps one slow passive poll (`status?passive=1`, every 30 s, on the shared
  `st.pollTimer`, so there is only ever one timer and `dispose` clears it). It also makes the
  browse side/head inert, disables the update button and dims both; `reenable` removes the
  inert/disabled state and runs the first-open path (library, status, current view). Never
  start a sync from that poll, and never touch `st.pollTimer` from `refreshStatus` while
  `st.disabled`.
- The config page's "Check index" uses `status?passive=1` too: a plain status request starts
  the first index download.

## Work Guidance

## Verification

- Test: `ui/desktop_retro_games_sprites_test.go` (`TestDesktopRetroGamesControlSprites`: sheet sizes, tokens, index
  map, no `--rg-cap`, no old joystick-ball colour). `TestDesktopRetroGamesPlayerBrowser` checks that the key's `::before`
  shows the keys sheet and that the file is served (200).
- Verify `TestDesktopRetroGamesTranslations`, `TestDesktopRetroGamesRegistration`,
  `TestDesktopRetroGamesViewsNeverRenderHTML`, `TestDesktopRetroGamesPlayerFrameIsLockedDown`,
  `TestDesktopRetroGamesPlayerTrustsOnlyItsOwnFrame`, `TestDesktopRetroGamesPlayerGivesEveryStartAFreshFrame`,
  `TestDesktopRetroGamesPlayerHasAMuteToggle`,
  `TestDesktopRetroGamesAppLifecycle`, `TestDesktopRetroGamesPlayerGivesTheGameTheKeyboard`,
  `TestDesktopRetroGamesStalledHintNeverCoversTheFrame`, `TestDesktopRetroGamesBrokenBadgeFollowsTheCardClass` and, with `AURAGO_RUN_BROWSER_SMOKE=1`,
  `TestDesktopRetroGamesBrowser`, `TestDesktopRetroGamesPlayerBrowser`,
  `TestDesktopRetroGamesPlayerBrowserFailure`, `TestDesktopRetroGamesPlayerBrowserHostileMessages`,
  `TestDesktopRetroGamesListFailureOffersRetry`,
  `TestDesktopRetroGamesPlayerBrowserRestartIgnoresTheOldPage` (holds the player route and makes zero-delay
  timers microtasks, so the old-document race is certain instead of lucky) and
  `TestDesktopRetroGamesBrowserStalledHint`. They drive the real shell (`desktopAuditBrowserWith`) with the
  REAL player page (`server.ServeRetroGamesPlayerUngated`, headers included); only archive.org's
  `browserfs.min.js` and `loader.js` are hijacked (`page.HijackRequests()`: an empty script and a fake
  `IALoader` that draws a test pattern, can be held back, fail or post junk). A sandboxed frame is
  out-of-process by default and its requests never reach the page-level router, so these tests launch
  Chrome with site isolation off (`disable-site-isolation-trials`, `disable-features=...IsolateOrigins,
  IsolateSandboxedIframes`); reach into the frame with `el.MustFrame()`. Screenshots land in
  `reports/retro-games/`. Server contract: `internal/retrogames/AGENTS.md`.

## Child DOX Index

None.
