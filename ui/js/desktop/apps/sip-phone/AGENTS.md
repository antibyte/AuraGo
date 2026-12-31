# Phone

## Purpose

Place and receive authenticated browser-media SIP calls. The same app also runs windowless as the desktop gadget.

## Ownership

- Files in `ui/js/desktop/apps/`: `sip-phone*.js`. Styles in `ui/css/`: `desktop-app-sip-phone.css`.
- Related guides: `internal/sipphone/AGENTS.md`.
- The scripts of the runtime, the gadget and the shared look (`sip-phone-*.js` in `ui/js/desktop/core/`) belong to this guide as well.
- `sip-phone.js` is the entry of the Phone app (lazy, loaded last): instances,
  events, keyboard, contacts loading, key tones and the missed badge. The app
  fills its window with a tactile telephone look (earpiece grille, recessed
  smoked-glass OLED readout display, sculpted 3D keypad with homing pip,
  illuminated hardware call controls and LED indicators) and no outer fake-phone
  statusbar or notch frame: one field "Name or number" with matches, three views
  (Dial, Recents, Contacts), settings in a sheet behind the gear, and the call
  pane that takes over during a call.
  Contacts come from `/api/desktop/integrations/contacts`. The same app runs
  windowless as the desktop gadget (see `sip-phone-gadget-runtime.js` below).
- `sip-phone.js` - Phone app entry (lazy, loaded last): instances, events,
  keyboard, contacts loading, key tones and the missed badge. Exposes
  `window.SipPhoneApp { render, dispose, open }`.
- `sip-phone-view.js` - Phone app skeleton and the rendering of the dial pad,
  favourites, recents, contacts, settings sheet, menus and toast (lazy). Regions
  are patched in place so scroll and focus survive. Exposes
  `window.SipPhoneView`.
- `sip-phone-call.js` - Call pane (lazy): the phases `out`, `incoming`,
  `active`, `ended` and `failed`, the trace of a finished call, the audio panel,
  the portrait flight, the microphone test in the sheet and the animation loop.
  Exposes `window.SipPhoneCall`. Styling for all of it:
  `ui/css/desktop-app-sip-phone.css`.
- `sip-phone-people.js` (core, main bundle) - Pure data without DOM: number
  equality (`sameNumber`, `digits`), people from contacts and favourites,
  matching by name, T9 and number, call grouping and durations. Exposes
  `window.SipPhonePeople`; it can be evaluated alone in Node.
- `sip-phone-look.js` (core, main bundle) - Icons, avatar, hues, theme reading
  (`theme(el)` sets `data-sip-light`), the aura (`SipPhoneLook.Aura`) and the
  wash behind a call. Exposes `window.SipPhoneLook`; it can be evaluated alone
  in Node.
- `sip-phone-chrome.js` (core, main bundle) - Fragment with the incoming card
  and the taskbar pill (`showSIPPhoneIncomingNotice`,
  `removeSIPPhoneIncomingNotice`, `renderSIPPhoneShellChrome`). No global. Shell
  CSS: `ui/css/desktop-sip-phone-shell.css`.
- `sip-phone-audio.js` (core, main bundle) - Fragment with the levels (gate
  0.004), the trace sampling (100 ms, 36 000 samples), the microphone test, the
  test tone and the call tones (incoming 660 Hz and 880 Hz every 1.8 s, outgoing
  425 Hz every 5 s). No global.
- `sip-phone-runtime.js` (core, main bundle) - Call state, SIP events, media,
  devices, last call and the trace. Exposes `window.SipPhoneRuntime`.
- `sip-phone-gadget-runtime.js` (core, main bundle) - Floating phone gadget:
  mounts `sip-phone.js` windowless into an unscaled 360 px machined handset body
  (with perforated earpiece grille, proximity lens dot and decorative side keys)
  on the draggable layer `#vd-sip-phone-gadget` inside `#vd-workspace` (instance
  id `sip-phone-gadget`). Grab handle `.vd-sip-gadget-grab`; drag surfaces are
  the handle, the header and the body padding; the menu offers open in window,
  always on top and remove from desktop. Settings keys `phone_gadget.*`
  (defaults in `desktop-foundation.js`, toggle in the Settings app). Body CSS is
  in `ui/css/desktop-sip-phone-shell.css` (shell bundle), the app CSS in
  `ui/css/desktop-app-sip-phone.css`. Exposes `window.SipPhoneGadget { init,
  sync, focus, blur }`. Inside the gadget the app's own `.sip-earpiece` is
  hidden and texts wrap inside the phone box (`overflow-wrap`).

## Local Contracts

- SIP Phone is split into main-bundle core files and lazy app files. The main
  bundle loads `sip-phone-people.js`, `sip-phone-look.js`,
  `sip-phone-chrome.js`, `sip-phone-audio.js`, `sip-phone-runtime.js` and
  `sip-phone-gadget-runtime.js` in that order. The app loads lazily through
  `module-loader.js` (key `sip-phone`): `sip-phone-view.js`,
  `sip-phone-call.js`, then `sip-phone.js`. Globals: `SipPhonePeople` (numbers,
  matching, favourites, call grouping; pure data), `SipPhoneLook` (icons,
  avatar, theme reading, aura, wash), `SipPhoneRuntime` (call state, media,
  levels, trace, last call, microphone test, test tone), `SipPhoneView`
  (skeleton, dial, list, sheet and menu rendering, toast), `SipPhoneCall` (call
  pane, trace, audio panel, portrait flight, animation loop), `SipPhoneApp = {
  render, dispose, open }` (instances, events, keyboard) and `SipPhoneGadget = {
  init, sync, focus, blur }`. `sip-phone-chrome.js` and `sip-phone-audio.js`
  expose no global: they are main-bundle fragments whose functions the runtime
  calls. Every JS file stays below the 1100-line budget of
  `ui/desktop_js_line_budget_test.go`.
- The views are Dial (favourites, the field "Name or number" with up to three
  matches, keypad), Recents and Contacts, switched by the tab bar or the
  segmented control; settings are a sheet behind the gear. Dial and list sit
  side by side from a 756 px container width (`isWide`). Each instance owns its
  runtime subscription, animation loop, Web Audio key-tone context (closed on
  dispose), contacts request (generation-fenced: loading, ready, no-results,
  error with retry, empty) and missed badge (`localStorage` key
  `aurago.sip-phone.recents-seen.v1`). A launch context or `open(windowId,
  context)` with a `context.dial` string preselects that number and returns to
  the dial view; it never dials. `window-shell-runtime.js` routes a `dial`
  context of an open phone window through `open`. All call media flows through
  `window.SipPhoneRuntime`. The app must keep the `data-sip-*` hooks, the
  observer-disabled controls and the always-enabled hang-up control asserted in
  `ui/desktop_sip_phone_test.go` and `ui/desktop_sip_phone_browser_test.go`, and
  keep `npm run test:sip-phone` (numbers, call kinds, outcomes and media setup in
  Node) green. It must not introduce voicemail or mailbox UI. Repaints keep host-owned focus,
  text selection and scroll; volume writes update the existing range in place; a
  list or the call pane is only replaced when its markup changed. Copy and
  favourite feedback reuse the shared translated Desktop strings, and motion
  honours the Desktop animation setting.
- Markup follows the mock-up naming. Everything sits inside `.sip-phone` and is
  styled by `css/desktop-app-sip-phone.css`: components are `sip-*` (`.sip-av`,
  `.sip-pad.sip-cpad`), states are `is-*` (`.sip-call.is-kp.is-keys`), custom
  properties are `--sip-*`. The shared rules (tokens, avatar, aura box, icon,
  incoming card, taskbar pill, gadget body) live in
  `css/desktop-sip-phone-shell.css` (shell bundle) and are scoped to
  `.vd-sip-incoming`, `.vd-sip-call-pill` and `.vd-sip-phone-gadget` as well;
  the menu is `.sip-menu` on `document.body`. Tokens follow the theme's
  materials: ground `--vd-mat-canvas-color`, raised `--vd-mat-card-color`, text
  `--vd-text`, accent `--vd-accent`, primary `--vd-mat-primary-*`, focus
  `--vd-accessibility-focus`. The call colours green `#17804a` and red `#d0353b`
  stay fixed. The phone reads the app materials like any other app and is not in
  `desktopAppMaterialsExempt`. `SipPhoneLook.theme(el)` sets
  `data-sip-light="true|false"` on the root from the computed canvas colour; the
  light values sit under that attribute. amiga darkens the accent text, the
  status colours and the scrim, voxel_world raises the second text and the track
  line, and organic changes the track line, because their grounds are neither
  near black nor near white; amiga and voxel_world also darken red and star for
  their grey cards. Sharp themes (amiga, cyberpunk, voxel_world,
  windows_xp, orbit, minimal, electronic_dreams) take key and card radius from
  `--vd-mat-card-radius`; round controls stay round.
- The aura is `SipPhoneLook.Aura`: a WebGL canvas that its box creates as the
  first child, with a CSS fallback when WebGL is missing or the context is lost;
  `destroy()` removes the canvas. The other side lights the upper half in the
  caller's hue, the own voice the lower half in an accent-derived colour (`--rt`
  and `--rm` on the portrait). Levels come from `SipPhoneRuntime.getLevels()`:
  one computation per frame, mapped and smoothed, in memory only, never stored
  or sent. The aura animates only while the phone is visible (`visible()` in
  `sip-phone-call.js`; a hidden phone looks again every 500 ms) and only while
  something moves. Reduced motion (`prefers-reduced-motion` or
  `body[data-animations="false"]`) keeps the levels live but damps them to 60 %
  and drifts at a quarter of the speed; a ringing aura swells in place instead
  of sending rings out.
- Call state is `SipPhoneRuntime.getState()`: `dialing` (from `dial()` until a
  call exists or it failed), `call`, `lastCall` with `outcome` `ended`,
  `cancelled`, `failed`, `missed` or `declined`, `silenced` and `ringStartedAt`.
  `lastCall` is written when the previous call is gone, from `recent_calls` by
  id; `hangup()` before an answer gives `cancelled` for a call of your own and
  `declined` for an incoming one, a failed `dial()` gives a synthetic `failed`
  with the readable message. `ended`, `cancelled` and
  `failed` keep a result view with **Call again** and **Done** (`ended` counts
  down 6 s, `failed` waits for **Close**); `missed` and `declined` close the
  pane. `dismissLastCall()` ends the view; the countdown, **Done** and **Call
  again** all go through it. Only an instance that showed the call takes its
  result, and the closing beeps play once per result. The trace (`getTrace()`)
  is sampled every 100 ms while own media run; above 36 000 samples neighbours
  merge and `step` doubles; `dismissLastCall()` or the next call drops it.
- Setup and recovery: waits for the microphone question and for ICE go through
  `sipPhoneWhileCurrent`, so hanging up or rejecting ends them at once and a
  late microphone stream is stopped. A stored input that is gone falls back to
  the default microphone. Failed state requests and a closed `EventSource` are
  retried after 2, 4, 8, 16 and then every 30 s.
- Event stream: the runtime holds `/api/desktop/integrations/sip/events` only
  while `sip_phone_enabled` is true, taken from the bootstrap at start and from
  `aurago:desktop-policy` live. Switching off closes it and reads the state once;
  a policy without the field (a closed desktop socket) changes nothing. Over
  plain http all tabs share six connections per host.
- Double presses: dialling, hanging up and closing a result put another control
  under the pointer and the focus. `dropStrayPress` in `sip-phone.js` therefore
  drops the second click of a double click, a second Enter or Space within 600 ms
  and a held key when they hit another control than the first press; any other
  key in between makes the next press count.
- Observer (`state.observer`, a call running in another tab): hang-up stays
  enabled, while mute, keys, volume and audio are disabled and the pane says so.
  A ringing call has no owner, so every phone may answer it. Routed inbound
  calls (any route other than `manual`) never get the card: they show a desktop
  notification, and the phone shows the route note without answer buttons. The
  incoming card `#vd-sip-incoming` and the taskbar pill `#vd-sip-call-pill` are
  built by `sip-phone-chrome.js`. The screensaver stops while `#vd-sip-incoming`
  exists (`screensaver-runtime.js`). Notices inside the phone use the phone's
  own toast; desktop notifications are for card and gadget errors and the route
  notice.
- The floating phone gadget (`ui/js/desktop/core/sip-phone-gadget-runtime.js`,
  main bundle) mounts the same app windowless into `.vd-sip-phone-gadget-host`,
  inside a fixed layer `#vd-sip-phone-gadget` in `#vd-workspace` (a sibling of
  `#vd-window-layer`, so its z-index is compared against `--vd-z-window`), under
  the reserved instance id `sip-phone-gadget`. The body is unscaled and 360 px
  wide. Its grab handle `.vd-sip-gadget-grab` (88 × 44 px) sits at the top; a
  click on it, Enter or Space, or a right-click on the gadget opens the menu
  (open in window, always on top, remove from desktop). Drag surfaces are the
  handle, `.sip-head`, `.sip-topline` and the body padding that holds no
  control; buttons, fields, links, sliders and `.sip-scroll` never start a drag.
  The body may hang over an edge, the handle may not. Z-index bands: resting
  `--vd-z-phone-gadget` (20, under the windows at `--vd-z-window` 100), focused
  150, pinned always on top 998; the incoming card uses 26000 and the app menu
  100000. `window.SipPhoneGadget = { init, sync, focus, blur }`. Settings keys
  `phone_gadget.enabled|position_x|position_y|always_on_top` persist through
  `/api/desktop/settings`, and the Settings app owns `phone_gadget.enabled`. The
  layer is hidden at viewport widths up to 640 px
  (`desktop-sip-phone-shell.css`).
- SIP Phone visible UI strings use `desktop.sip_phone_*` keys in all 16
  `ui/lang/sip_phone/*.json` files (identical key sets). The dock name is
  `desktop.app_sip_phone`; the gadget menu uses `desktop.phone_gadget_*` and its
  settings toggle `desktop.settings_phone_gadget`.
- The keypad never focuses the number field: digits, long-press `0` to `+` and
  backspace write into it from the pads, so touch dialing does not summon the OS
  keyboard; direct field editing remains. A letter typed anywhere starts a name
  search in the field, `/` focuses the search, Enter dials or answers, and
  Escape closes the menu, the audio panel, the sheet, then the in-call keys,
  then clears the number. During an active call digits send DTMF and `M` mutes.
  `open()` preselects and never dials; `dial()` never runs twice (`pending`,
  `aria-busy`). Verify `node scripts/test-sip-phone.mjs` (number equality, call
  kinds, last call outcome, hue distance) and `go test ./ui -run
  '(?i)TestDesktopSIPPhone'`.

### Texts and formats

- The Phone app formats its call times with `SipPhonePeople` (`duration`, `clock`).

## Work Guidance

## Verification

## Child DOX Index

None.
