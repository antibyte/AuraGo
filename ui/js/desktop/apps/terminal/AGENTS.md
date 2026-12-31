# Terminal

## Purpose

Workspace shell terminal with a CRT look and the Retro-Net line.

## Ownership

- Files in `ui/js/desktop/apps/`: `terminal*.js`. Styles in `ui/css/`: `desktop-app-terminal.css`.
- Related guides: `internal/retronet/AGENTS.md`.

## Local Contracts

- Terminal uses xterm 6 with the WebGL addon. CRT capture includes every canvas
  below `.xterm-screen`, including the unnamed WebGL text canvas. Preserve the
  drawing buffer and usable DOM/CSS fallback after context loss.
- `terminal.js` - Standalone workspace terminal and Retro-Net dialer. Exactly
  one live socket per window: the shell (`/api/code-studio/terminal`) **or** a
  Retro-Net session (`/api/desktop/retronet/connect?entry=<id>&cols&rows`, in
  `terminal-retronet-session.js`; never a host or port). With `retronet_enabled`
  (bootstrap, updated by `aurago:desktop-policy`), not read-only and no `path`
  context, it opens on the directory (`terminal-retronet-directory.js`, drawn
  on the alternate screen with auto-wrap off; entry `00` = shell, last entry in
  `aurago.desktop.terminal.retronet.last`); otherwise, and after a directory
  403, it behaves as the plain shell. `Ctrl+]` (never forwarded to a service)
  and the toolbar return to the directory. Opening the directory, a dial or the
  shell calls `resetScreen()` (`term.reset()` plus a queued RIS that shows the
  cursor); a result keeps the session output and only restores the normal
  screen, modes and mouse reporting (`PLAIN_SCREEN`).
  Dialing runs the modem sequence and the optional baud throttle from
  `terminal-modem.js` (`aurago.desktop.terminal.baud`, default off) in parallel
  with the socket and shows `CONNECT` only after both finished; output before
  `CONNECT` is buffered up to the throttle's queue limit
  (`TerminalModem.MAX_QUEUE_BYTES`, 1 MiB), more skips the animation; results print
  the Hayes code plus `desktop.terminal_retronet_result_<reason>` (also the
  browser-only `local_hangup` and `lost`), and keys in the first 400 ms after a
  result are ignored. Screen geometry lives in `terminal-geometry.js`
  (`window.TerminalGeometry`: `MODES`, `create` → `set(mode)`/`mode`/`refit`/`dispose`;
  modes `fit`, `vt`, `bbs`, `c64`; terminal.js switches only through `setGeometry(next)`).
  The directory and the shell use `fit`. Every Retro-Net session gets a pinned classic screen:
  `bbs` entries 80×25, `c64` entries 40×25, Telnet `world` entries and all SSH entries (catalog
  and own) the 80×24 VT screen `vt`. The grid is pinned synchronously, so the session URL
  carries it (the server's first NAWS and SSH PTY size) and no `resize` frame ever follows
  (`TerminalRetroNetSession` has no resize); `onTermResize` sends the shell's grid
  (`{"type":"resize","cols","rows"}`) while the shell socket is open and redraws the
  directory. The shell socket speaks Code Studio's protocol: keystrokes leave as binary
  UTF-8 frames (`ws.send(encoder.encode(data))`) because the server's terminal loop reads
  text frames as control messages only, output arrives as binary frames, `openShell()`
  sends the current grid once the socket opens, and the line-mode fallback's
  `{"type":"line"}` text frame is a control message that is never written to the screen.
  Opening the shell focuses xterm, as the directory does, but only while the window is
  active (`ctx.isActive`), so a policy event never takes the keyboard from another window.
  `bbs` entries use a fixed 80×25 grid with the vendored `Aura VGA` font
  (Px437 IBM VGA 8x16, CC BY-SA 4.0, `ui/fonts/Px437-LICENSE.txt`), `c64`
  entries 40×25 with the vendored `Aura C64` font (C64 Pro Mono by Style,
  `ui/fonts/C64_Pro_Mono-STYLE.woff`, unmodified under its original name,
  licence and hashes in `ui/fonts/C64_Pro_Mono-LICENSE.txt`; the licence allows
  `@font-face` embedding only in software provided to end users free of
  charge, so never link or offer the
  `.woff` as a download); both fonts are credited in `THIRD_PARTY_LIBRARIES.md`.
  Pinned grids set `data-terminal-geometry`, wait for their font (then change
  the size once so xterm measures the loaded font) before the first fit and
  centre the grid with letterbox padding inside a glass border. Retro styles
  give the `.xterm` `clamp(16px, 3%, 30px)`, which CSS resolves against the
  width on every side (the shell keeps it); `vt` and `bbs` use a per-axis
  border instead: `GLASS_X` 2 % of the glass width left and right, `GLASS_Y`
  3 % of its height top and bottom, `GLASS_MIN` 12 px at the least, never more
  than the style's padding and none in modern. It keeps the grid's corners
  inside the glass's rounded corners (an ellipse of 5 % × 7 %) and the CRT's
  1.8 % edge fade. `c64` keeps the style's padding. `bbs` and `c64` keep line
  height 1 (VGA blocks come from the font) and no scrollback. `bbs` takes the
  largest size in 0.5 px steps, down from the size its em cell allows, that
  fits the glass. `c64` (`pixels: 8`) scales
  by whole device pixels: font size 8k/DPR for the largest k whose grid fits,
  so a C64 pixel is k device px. The WebGL renderer floors the measured
  advance in device px: a width one px short gets `letterSpacing` 1 (the DOM
  renderer after a lost WebGL context does not floor; its refit drops it
  again). The rounded font box (ceiled) is never corrected: `lineHeight`
  stays 1, any height mismatch tries k−1. At DPR 2 odd k always fails (cells
  of 42/26 px), so a 960×720 window gets a 640×400 C64 screen at DPR 1 and 2;
  with no exact k (tiny glass; DPR 1.25 below 24 px, DPR 1.5 below 24 px
  cells) it falls back to the 0.5 px steps. Sizes come from
  `offsetWidth`/`offsetHeight` (window animations transform the box); a refit
  at the same k keeps the spacing, so it changes no xterm option.
  `c64` uses xterm's alpha glyph atlas (`allowTransparency`; the opaque atlas
  antialiases for LCD and a glyph's fringe overwrites the previous cell's edge
  column) and refits on a DPR change (`matchMedia('(resolution: …dppx)')`).
  Known limitation: the browser's greyscale antialiasing (seen in Chrome on
  Windows, also on a plain canvas) softens vertical glyph edges with a faint
  one-px halo on each side; block art stays seamless.
  `vt` (classic services assume a VT100; towel.blinkenlights.nl draws 19-row
  frames that a shorter screen scrolls into stale rows) has no font of its
  own: it takes the style's font family (loaded at the style's size; the
  style's line height is not used), keeps the 1000-line scrollback (MUD
  players read back) with xterm's 14 px scrollbar in a strip right of the
  grid, taken from the right letterbox where that is wide enough (the grid
  stays centred in the glass; a narrower letterbox moves the grid left by the
  difference), and its letterbox shows the style's background (xterm's
  viewport, or the CRT's theme background). Font: the largest 0.5 px step whose grid fits
  at line height 1, i.e. whose 80 columns fit the width, or whose rows fit the
  height where they do not at line height 1 (a wide, short glass: the sides
  take the rest; the 960×720 window and a maximized one are such glass for
  Share Tech Mono). The search starts at the current size and moves to the
  size the measured cells scale to, between the largest size that fit and the
  smallest that did not; after a fit it tries one step more (whole device px
  cells keep their size over some 0.5 px steps). `MIN_FONT_SIZE` 6 at the
  least, clipped below that. The search measures at the current line height,
  so rows do not collapse and spread again on screen: xterm's cell is
  `floor(base × lineHeight)` device px, so the font's box `base` is
  `ceil(cell / lineHeight)`. Rows: then spaced like a CRT raster to fill the
  height: the largest device px cell height whose 24 rows fit, as
  `lineHeight = (cell + 0.5) / base` (xterm floors the product), at most
  `MAX_LINE_HEIGHT` 2, where a tall glass keeps a letterbox above and below;
  a height xterm does not give is retried a px lower, twice, else line height
  1 stays. Only while the WebGL addon is loaded (`canSpace`, `!!canvasAddon`
  in terminal.js): its custom glyphs (`customGlyphs`, default on) draw block
  elements and box drawing over the whole spaced cell, so they still join
  (text glyphs sit centred in the cell). xterm's DOM renderer (modern style,
  a lost WebGL context) draws them from the font, so `vt` keeps line height 1
  there; the context-loss refit drops the spacing. `ceiling` keeps the last
  fit (glass, font, spacing allowed, size, line height, grid): an unchanged
  glass whose cells measure the same takes one probe and writes nothing
  (every option written re-measures and rebuilds the WebGL atlas). A resize or
  style change changes font and line height, never 80×24; the style select
  stays enabled and a new style re-pins with its font. xterm 6.0 syncs its
  viewport (scrollbar, scroll position) only on buffer resize and scroll
  events, so after a fit that changed the cell the scroll position would stay
  in the old cell height and the next wheel tick would jump by
  `ydisp × (1 − old / new)` lines: the geometry re-syncs it the way xterm does
  after a buffer switch (`term._core._viewport`: `_latestYDisp` cleared, then
  `queueSync()`; private, guarded).
  `fit` uses the fit addon at the style's font. A pinned grid stays through
  the result; `set('fit')` (directory, shell, policy switch, directory 403)
  restores the style's font, size and line height, which are never changed or
  saved. The directory redraws for any grid. Retro sessions set
  `convertEol=false`, the shell restores `true`.
  C64 calls put on the `commodore64` style with `persist=false`
  (never saved; dispose drops it), lock the style select (disabled, `title`
  and an `aria-describedby` screen-reader note with
  `desktop.terminal_retronet_style_locked`), switch to a blinking block cursor
  on a black screen and paint the letterbox in the C64 border colour `#706DEB`.
  The look stays through the result and is left only through `setGeometry()`
  (directory, shell, policy switch, directory 403), which restores the saved
  style, cursor and select. `C64_FRESH_SCREEN` (SGR reset, clear, cursor to row
  25) goes out right before the first board byte, matching the server's PETSCII
  model; the coordinator writes nothing during the call. After CONNECT the
  Telnet notice and the C64 key hint (`TerminalText.wrapHints`) stay for
  `C64_HINT_HOLD_MS` (2 s) while board output waits; a key (colour keys too,
  forwarded) or a full queue ends the hold early, a local hang-up drops the
  held output and a remote end shows it before the result. Colour keys
  (`attachCustomKeyEventHandler`, live C64 calls only): Ctrl+Shift+1–8,
  Alt+Shift+1–8 and Ctrl+Shift+9/0 by `event.code` send `ESC[64;n~`
  (`TerminalRetroNetSession.c64ColorKey`), prevent the browser default and never
  reach xterm. BEL in a C64 call beeps through `TerminalAudio.beep` under the
  key-click rules, at most one tone per 150 ms and only on a running
  AudioContext. The gap counts from the tone itself: the first BEL creates
  the context, whose constructor can block the page for 100-200 ms, and BELs
  parsed behind that stall add no tone. The directory marks `c64` entries
  `[C]` (never checked) and explains the marker in its help when one is listed.
  Category headings are
  divider rows (`headingLine`): a double rule, the upper-cased category label in
  bold cyan, then a dim rule that fills the row. The title (`headerLine`) is
  bold bright white; entry numbers are dim on unselected rows only. Every entry
  row (`entryLine`) is exactly `width` cells: name and description are padded by
  display width, and the last-seen column is dropped when the description would
  get fewer than 12 cells. The selected row takes the `selectionSgr` option (a
  function; `terminal.js` returns `modernBar`). A non-empty return value is an SGR
  background with bright white text, used for Modern's theme bar, and the marker
  keeps that text colour; an empty return value keeps inverse video, as in the
  retro styles.
  `world` entries edit lines locally while `echo.remote` is false and suppress
  local echo and history while `echo.hidden` is true. Input leaves in UTF-8
  frames of at most 16 KiB (server read limit 64 KiB). The host-key prompt
  takes the localized letters first, then ASCII Y/N (Greek uses Latin Y/N).
  Admins manage own entries in `terminal-retronet-entries.js` (modal,
  `retronet.entries` setting): it re-reads the directory and merges before
  saving, and also refuses `localhost` names; type `c64` always stores charset
  `petscii` and hides the charset row. `terminal-text.js`
  (`window.TerminalText`: `cellWidth`, `cells`, `fitToCells(value, width, pad)`,
  `printable`, `sentences(parts)`, `wrapHints(value, width)`,
  `wrapWords(value, width)`) is the single display-width source (vendored
  xterm's Unicode 6 table); `printable` strips control characters
  from API-provided and translated strings (names, descriptions, fingerprints, host,
  result text) before the coordinator or directory writes them. The coordinator's dim
  lines (Telnet notice, results) wrap between words at `term.cols - 1` through
  `wrapWords` (never cut); key hints pack through `wrapHints`; the CONNECT
  announcement joins its parts through `sentences` (a full stop only where
  sentence punctuation, CJK included, is missing). The coordinator, directory
  and entry editor call `t(key)` without params and fill `{{name}}`
  themselves (the shared `t()` uses `replaceAll`, where `$&`/`` $` ``/`$'`
  in names would be patterns). The service's own byte
  stream passes unchanged so ANSI works. Modem sounds follow the key-click
  rules. Style catalog in `terminal-styles.js`
  (`window.TerminalStyles`: `ids`, `normalize`, `load`, `save`, `profile`,
  `applyXterm`, `effectControls`, `loadEffects`, `saveEffects`, `resetEffects`,
  `icon(name)` (a 16×16 inline SVG line icon string, `aria-hidden`),
  `setButton(button, name, label, title)` (sets an icon and a label span; the
  label is written with `textContent`, and `aria-label` and `title` carry the
  name), `toolbarMarkup(o)` (the console header markup, see below),
  `syncRange(input)` (writes the slider's fill to `--vd-fill`) and
  `modernTheme(el)` (see below)). `profile()` returns the static profile: for
  `modern` that is the built-in `MODERN_THEME` palette, and `terminal.js` replaces
  it with `modernTheme(root)` in `modernLook()`. `modernTheme(el)` reads
  `--vd-mat-well-color` and `--vd-accent` from the app root through a hidden probe's
  computed `background-color`, converted to RGB on a 1×1 canvas. A transparent or
  unparsed result counts as unresolved and the fallbacks apply; a partly transparent
  colour is blended over black. The background is the well colour with its linear luminance capped
  at 0.012 and its hue kept: a darker well keeps its colour, a light theme gets a
  dark tone in its hue, and without a well colour it is the built-in background.
  With a well colour, `cursorAccent` is the background too. When the accent has a
  contrast of at least 3:1 against that background, the cursor is the accent and
  the selection is the background mixed 65 % / 35 % with the accent; otherwise the
  cursor and selection keep the built-in values. `selectionSgr` is the directory
  bar's SGR prefix: the accent mixed into the background at the largest accent
  share from 60 % down to 20 % (5 % steps) that keeps white text at 4.5:1 or
  better; with no usable accent, or no step passing, it is a fixed quiet blue bar.
  `barSgr` is a private helper of `modernTheme`, not a member of
  `window.TerminalStyles`.
  IDs: `modern`, `amber`, `green`, `apple2`, `commodore64`,
  `ibm3278`, `vintage`, `mono-green`, `transparent-green`, `color-monitor`.
  Persist `aurago.desktop.terminal.style` and audio mute
  `aurago.desktop.terminal.audioMuted`. Retro styles use vendored
  xterm 6 with its WebGL addon, original WebGL CRT in `terminal-crt.js`
  (`window.TerminalCrt.create` → `setProfile`/`setEnabled`/`resize`/`dispose`/`usesFallback`;
  captures every `.xterm-screen` canvas at its CSS offset and scale;
  output is capped at DPR 1.25 and 30 fps, never stretches text to fill the tube),
  CSS bezels, and Web Audio key-clicks in `terminal-audio.js`
  (`window.TerminalAudio.create` → `setProfile`/`setMuted`/`playKey`/`beep`/`dispose`).
  Load order (`module-loader.js`, mirrored by the browser fixtures): xterm.css,
  desktop-app-terminal.css, then the 13 scripts `xterm.min.js`,
  `xterm-addon-fit.min.js`, `xterm-addon-webgl.min.js`, `terminal-styles.js`,
  `terminal-crt.js`, `terminal-audio.js`, `terminal-text.js`,
  `terminal-geometry.js`, `terminal-modem.js`, `terminal-retronet-directory.js`,
  `terminal-retronet-session.js`, `terminal-retronet-entries.js`, `terminal.js`.
  The baud throttle (`TerminalModem.createThrottle`) counts units: one per code
  point outside escapes and one per complete escape sequence; a synchronized
  block `ESC[?2026h`...`ESC[?2026l` (the PETSCII repaints) is one unit; an
  unterminated block ends as one unit once it holds 64 KiB, or 1 s after the
  throttle stalled on it; the queue is scanned incrementally (each byte once)
  and CAN/SUB cancel an escape. Scope is this app only. Reduced motion
  and `dataset.animations === 'false'` disable flicker, burn-in, animated grain, and audio.
  The native Effects dialog applies bounded sliders to the existing renderer,
  without recreating xterm or its socket. The dialog
  (`.vd-terminal-effects-dialog`) is a flex column while open: a fixed header
  (title, style name, close button), a footer (saved hint and reset), and between
  them the body
  (`.vd-terminal-effects-body`), which scrolls. The header has no sticky
  positioning. Each slider's fill is the custom property `--vd-fill`, which
  `TerminalStyles.syncRange` sets on open and on every input; the track gradient
  reads it. The entrance animation (`vd-terminal-dialog-in`, 140 ms) runs only
  under `prefers-reduced-motion: no-preference` and when `body` does not have
  `data-animations="false"`. Preferences live per style in
  `aurago.desktop.terminal.effects.v1`; malformed/blocked storage falls back
  to presets, and reset affects only the selected style. Overall intensity zero
  restores unwarped source output and removes reflection. Brightness, bloom,
  scanlines, curvature, afterglow, phosphor mask, vignette, glass reflection,
  noise, flicker, jitter, rolling interference and color fringing are independent.
  Reduced motion also pauses jitter/interference; static adjustments remain.
  Glass reflection is a pointer-transparent CSS layer, available in fallback.
  CSS fallback supports intensity/brightness/bloom/scanlines/vignette/reflection;
  the dialog disables unsupported effects and explains the limitation. Dispose
  closes the dialog and releases its media-query/mutation observers. Zero burn
  removes temporal persistence even when instantaneous bloom remains enabled.
  Retro appearance follows cool-retro-term's luminous phosphor, scanlines,
  subtly curved glass and recessed bezel using original rendering code. Keep
  profile curvature gentle so text rows remain nearly straight. Share Tech
  Mono is embedded as `Aura Terminal`; pixel profiles retain Press Start 2P.
  The mono phosphor mapping (`phosphor()` in the shader of `terminal-crt.js`,
  active where `u_mono` is 1) takes each
  sample's luma (0.299, 0.587, 0.114) blended 35 % toward its peak channel,
  divides it by `u_fgLight`, clamps to 1 and raises it to the power 1.5 (the
  contrast exponent), then draws it in the profile's phosphor colour.
  `u_fgLight` comes from `foregroundLight(theme.foreground)`: the style's
  foreground through the same blend, floored at 0.2 (1 when the colour is not
  `#rrggbb`), so a sample at the foreground's level maps to full light for
  foregrounds above the floor. Coloured backgrounds therefore stay below the
  text. `setProfile` sets `u_mono` to 0 for profiles with `color: true`
  (`commodore64`, `color-monitor`), which keep their colours.
  Additive bloom and decaying persistence share a half-resolution blurred
  source buffer; never feed warped output back into the source. The native
  xterm layer stays interactive and is visually hidden only after a WebGL frame.
  Housing materials, seams, vents and localized wear live in the app CSS;
  older Apple II/Vintage cases show more wear. Decorative hardware is hidden
  from accessibility and pointer input. Its LED follows the existing localized
  socket status via `data-terminal-state`; Modern has no hardware frame. Keep compact
  cases inside the app without changing xterm's measured screen padding.
  The console header (`.vd-terminal-toolbar`, from `toolbarMarkup`) has a status
  group and an actions group. The status group holds the status dot
  (`.vd-terminal-status-dot`, coloured by `data-terminal-state` on the app root),
  the status text (`[data-terminal-status]`, `role="status"`), the status detail
  (`[data-terminal-status-detail]`, the dialled entry's name, set only while
  dialing and connected) and the grid readout (`[data-terminal-grid]`,
  `cols×rows`, `aria-hidden`). The actions group holds the Retro-Net button
  (`[data-terminal-retronet-action]`, hidden in the directory and while Retro-Net
  is off and no call runs; its action is `directory`, or `hangup` while dialing or
  connected), the baud field (`[data-terminal-baud-label]`, shown only with
  Retro-Net), a separator that hides with the baud field, the style select
  (`[data-terminal-style]`), the Effects button (`[data-terminal-effects]`,
  `aria-haspopup="dialog"`) and the sound toggle (`[data-terminal-audio]`). The
  sound toggle keeps one label (`desktop.terminal_audio`); its state is in
  `aria-pressed` and its `title`, and it is hidden for non-retro styles. The
  Retro-Net and sound buttons update their text through `setButton`, not through
  `textContent` on the button. `toolbarMarkup(o)` escapes the texts it receives
  (`esc`); the option lists (`baudOptions`, `styleOptions`) are markup built by
  `terminal.js`, which escapes the baud labels and style names. `setButton()`
  writes the label with `textContent` and sets `aria-label` and `title` as
  attributes. Under `forced-colors: active` the status dot, the separator, and the
  slider track and thumb use system colours. Icons are inline SVG from `icon()`.
  The container
  queries on `.vd-terminal-app` (`container: terminal / inline-size`): at 680 px
  and below, the buttons become 32 px icon-only squares and their labels are
  visually hidden; at 520 px and below, the grid readout and the status detail
  are hidden, the gaps shrink, and the select fields get a maximum width (the
  baud label a smaller one).
  Modern (`data-terminal-style="modern"`) takes its colours from the desktop
  theme. `modernLook()` in `terminal.js` calls `modernTheme(root)`, writes the
  background to `--vd-term-screen-bg` on the app root (the screen uses it), sets
  `term.options.theme` when the background, cursor, selection or bar changed, and
  redraws the directory with the new bar. It runs after every `setGeometry()` call
  except `c64`. Keep this rule: every geometry change re-applies the Modern look,
  because `leave()` in `terminal-geometry.js` puts the static profile theme back
  through `applyXterm`. A pinned grid refits with it. A `MutationObserver` on `document.body` (attributes
  `data-theme`, `data-scheme`, `data-fruity-mode`, `data-accent`, `style`) re-runs
  it one animation frame later; `cleanup()` disconnects that observer and cancels
  the pending frame. The palette rule: the 16 ANSI colours and the foreground are
  fixed in `MODERN_THEME`, and the background, cursor, cursor accent, selection and
  directory bar come from `modernTheme(el)`. Normal colours are deep enough to
  carry bold white text as a bar background, as BBS screens use them, and bright
  colours are vivid. The `.xterm` padding rule needs
  `:not([data-terminal-geometry])`, so it applies only in fit mode; pinned `vt`,
  `bbs` and `c64` grids keep the layout from the geometry module. The xterm viewport
  background is transparent (`!important`), so the screen's own background shows
  through and no second colour sits behind the grid. Under
  `data-terminal-renderer="webgl"`, for every style, `.xterm-scrollable-element`
  is transparent too (`!important`): xterm paints the theme background on that
  element over exactly the content box, and the CRT overlay's alpha below 1 in the
  transparent-green glass (0.82) would show that box as a lighter rectangle. The viewport scrollbar is an
  8 px `::-webkit-scrollbar` with a transparent track, a translucent light thumb
  and no arrow buttons. The viewport also sets `scrollbar-width: auto` and
  `scrollbar-color: auto`: the window content sets `scrollbar-color` on every
  descendant, and Chromium then ignores the `::-webkit-scrollbar` rules, so it
  must be reset for them to apply. Engines without `::-webkit-scrollbar` get
  `scrollbar-width` and `scrollbar-color` through
  `@supports not selector(::-webkit-scrollbar)`.
  The housing has no thin wear streaks: wear is the localized scuffs on
  `.vd-terminal-bezel::after`, whose opacity is `--vd-term-wear` per style, and
  the seam is a fixed line on `::before`. The power symbol is an inline SVG
  (`icon('power')`) inside `.vd-terminal-power`. The maker plate
  (`.vd-terminal-maker`) shows a phosphor-type line from its `::after`, whose
  content is `var(--vd-term-phosphor)`; each retro style sets that value in the
  stylesheet, and a style without one shows nothing.
  The dialing blink is the declaration `animation: vd-terminal-led-dial`, which
  appears once in `desktop-app-terminal.css`. Its selector list covers the LED and
  the status dot while `data-terminal-state` is `desktop.terminal_dialing`
  (`.vd-terminal-led` and `.vd-terminal-status-dot`), under
  `prefers-reduced-motion: no-preference` and
  `body:not([data-animations="false"])`; otherwise the LED stays lit. A test counts
  the declaration (`desktop_terminal_styles_test.go`), so it must stay exactly once,
  and any selector that blinks belongs in that one list.
  Browser verification is
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopTerminalRetro(Net(C64)?)?Browser' -count=1 -v`
  (styles/CRT, Retro-Net and the C64 call, each in both motion modes; the
  Retro-Net run also checks the 80×24 VT screen: 80×24 in the session URL,
  rows filling at least 95 % of the height inside the glass border at 960×720
  and 1600×994, a tall 600×840 window taking its font from the width with
  spaced rows, a pixel readback of full and half blocks, a vertical and a
  horizontal line across spaced rows without a gap (also at DPR 1.25), line
  height 1 with rows edge to edge after a lost WebGL context and in the modern
  style, one wheel tick in the scrollback moving as far after a refit as
  before, a larger font in the larger window, towel-style 19-row frames
  without stale rows, a style change, no resize frame and the style font after
  leaving; the C64
  grid also at DPR 1.25 and 1.5, each with a pixel readback of half-block art
  from xterm's WebGL canvas that fails on seams; all use
  `ui/desktop_terminal_harness_test.go`, the Retro-Net fixture is
  `ui/testdata/terminal-retronet-fixture.js` plus
  `ui/testdata/terminal-retronet-c64-fixture.js`, which keeps the C64 hint
  hold's timer callback for manual release so hold checks need no deadline).
  Retro-Net module behaviour: `npm run test:terminal-retronet` (five Node
  scripts: modem, geometry, directory, session, entries; also run by
  `TestDesktopTerminalBehaviourScripts`). Static contracts, the C64 font and
  the Node scripts: `go test ./ui -run TestDesktopTerminal -count=1` (the
  browser tests skip without `AURAGO_RUN_BROWSER_SMOKE=1`).
  WebGL/canvas failure uses CSS fallback and keeps the WebSocket. The shell
  socket (`openShell`) ends in one of two ways. `onerror` acts only while the
  socket is the current `ws`: before `onopen` it calls `onclose` directly, and after
  `onopen` it sets `desktop.terminal_unavailable` and nothing else. `onclose`
  runs once (the `ended` flag guards it) and picks its state from whether
  `onopen` ran: a socket that never opened ends as `desktop.terminal_unavailable`,
  one that was open as `desktop.terminal_stopped`. Without Retro-Net it writes
  that status as a dim line (after a line break when the socket had opened).
  After an error on an open socket, the close event that follows sets the
  stopped state (and, without Retro-Net, the dim line). With Retro-Net on and mode `shell`, the end
  writes the press-key text as a dim line and enters the result state
  (`enterResult()`) instead. Style
  changes wait for `document.fonts.load` before changing xterm options or
  creating the canvas renderer, then fit once. Ignore stale font completions
  after another style selection or disposal. Exposes
  `window.TerminalApp = { render, dispose }` with a per-window instances Map.
  The standalone window opens at 960x720 (4:3 CRT framing), scaling both axes
  together on smaller desktops; saved session bounds, user resizing and mobile
  maximization remain unchanged. Browser coverage delays the `commodore64`
  style's pixel font (Press Start 2P) on first load and checks its measured
  glyph width as well as constrained opening sizes.
  Visible strings use `desktop.terminal_*` plus `desktop.terminal_style*`,
  `desktop.terminal_audio*` and `desktop.terminal_retronet_*` (including one
  description per catalog entry) in all 16 desktop locales. Package contracts:
  `internal/retronet/AGENTS.md`; operator docs: `documentation/retro-net.md`.

### App theme bridge

- The built-in Terminal screen may stay on a dark terminal surface (the Modern
  screen's theme-derived background, which falls back to the built-in dark
  background when the theme has no well colour; retro screens keep their own dark
  backgrounds); toolbars follow theme.

## Work Guidance

## Verification

- `go test ./ui/ -run TestDesktopTerminal`

## Child DOX Index

None.
