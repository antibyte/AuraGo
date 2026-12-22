# Desktop SIP Phone — Design Record and Build Contract

Status: Approved (2026-12-22, user: "Ja, einbauen"). The approved mock-up is the visual and behavioural source of truth.

## Decisions
1. **Aura**: a call is shown as light around the caller's portrait. The other side lights the upper half in the person's own hue, the own voice lights the lower half in the desktop accent. Levels come from the real audio, live in memory only and are never stored or sent.
2. **No device chassis in the window.** The app fills the window and uses the theme's `--vd-mat-*` materials. The desktop gadget is the slim phone body.
3. **One field** "Name or number" with T9, name and number matches. Three views (Dial, Recents, Contacts); settings are a sheet behind the gear. Two columns from 756 px container width.
4. **After a call** a result view stays: redial or done (6 s countdown, failed calls stay). Incoming calls ring through a card on the desktop, running calls through a pill in the taskbar.
5. The keypad never focuses the field, `open()` never dials, a call is never started twice.

## Files
| File | Loaded | Exposes | Content |
| --- | --- | --- | --- |
| `ui/js/desktop/core/sip-phone-people.js` | main bundle | `window.SipPhonePeople` | pure data: numbers, contacts, favourites, matching, call grouping |
| `ui/js/desktop/core/sip-phone-look.js` | main bundle | `window.SipPhoneLook` | icons, avatar, colours, theme reading, aura renderer, wash |
| `ui/js/desktop/core/sip-phone-runtime.js` | main bundle | `window.SipPhoneRuntime` | call state, media, levels, trace, last call |
| `ui/js/desktop/core/sip-phone-chrome.js` | main bundle | functions used by the runtime | incoming card, taskbar pill |
| `ui/js/desktop/core/sip-phone-audio.js` | main bundle | functions used by the runtime | levels, trace sampling, microphone test, test tone, call tones |
| `ui/js/desktop/core/sip-phone-gadget-runtime.js` | main bundle | `window.SipPhoneGadget` | gadget body, drag handle, menu |
| `ui/js/desktop/apps/sip-phone-view.js` | lazy | `window.SipPhoneView` | skeleton and dial/list/shell/sheet rendering |
| `ui/js/desktop/apps/sip-phone-call.js` | lazy | `window.SipPhoneCall` | call pane, trace, audio panel, portrait flight, animation loop |
| `ui/js/desktop/apps/sip-phone.js` | lazy, last | `window.SipPhoneApp` | instances, events, keyboard, contacts loading, key tones |
| `ui/css/desktop-sip-phone-shell.css` | shell bundle | | tokens, avatar, aura box, card, pill, gadget body |
| `ui/css/desktop-app-sip-phone.css` | lazy | | everything inside `.sip-phone` |

Bundle order: `people`, `look`, `chrome`, `audio`, `runtime`, `gadget`. Every JS file stays below 1100 lines. The people and look files are IIFEs that put no names into the bundle scope, so tests can evaluate them alone. The app modules use only `window.SipPhone*` and the mount context.

## Contract: SipPhonePeople
```
digits(value)                  digits of the user part; sip:/sips: and @host removed
sameNumber(a, b)               true when both name the same line (rules below)
build(contacts, favorites)     -> people[]: { key, name, nums:[{kind:'mobile'|'phone', value}], fav, only }   only=true: favourite without a contact
byNumber(people, value)        -> { person, num } | null
favorites(people, favorites)   -> [{ target, label, person|null }]  in stored order
match(people, input)           -> up to 3 [{ person, num, html:{name, sub}|..., score, by:'name'|'t9'|'number' }]; name/sub are escaped HTML with <mark>; sub is null when only the kind label belongs there
initials(name), firstName(name)
describe(remoteParty)          -> { known, name, number, kind, hue, initials } from the remembered people; number is display text without sip: and, for numeric users, without @host
remember(contacts, favorites)  stores the newest people for describe(); knownPeople() returns them
groupCalls(calls, people, { filter:'all'|'missed', query, now, lang }) -> [{ day:'heading', rows:[{ key, person, name, number, kind:'in'|'out'|'missed'|'declined'|'unreached', seconds, time, count, call }] }]
callSeconds(call), duration(seconds) '4:12' | '1:04:09', clock(seconds) '04:12'
```
`sameNumber`: SIP users with letters compare `user@host` case-insensitively (host ignored when one side has none). Numbers compare by digits: equal; or, when both have at least 7 digits, a national number (one leading 0) equals an international one (`+`/`00`) when the rest after the 0 is its tail and 1–3 digits remain. No fixed country code.
A call is `missed` when it is inbound, has no `answered_at` and `end_reason !== 'rejected'`; `declined` when inbound and rejected; `unreached` when outbound without `answered_at`. Neighbouring rows of the same day, line and kind fold into one with `count`. Day headings: today and yesterday from `Intl.RelativeTimeFormat(numeric:'auto')` with a capital first letter, otherwise weekday, day and month.

## Contract: SipPhoneLook
```
icon(name, cls)                SVG markup, all icons of mock/src/app.js ICONS, class "sip-i"
avatar(party, cls)             '<span class="sip-av …" style="--h:…">LB</span>' or the unknown avatar; party = {hue, initials} | null
hue(name)                      HUE_SET + salted hash from the mock-up
theme(el)                      -> { light, ground:[r,g,b], mine:[r,g,b 0..1], accentHue, accentChroma } from the computed --vd-mat-canvas-color and --vd-accent (also color-mix/color(srgb …)); sets el.dataset.sipLight; cached per frame, re-read when body[data-theme|data-scheme|style] changes (watchTheme(fn) -> unsubscribe)
theirs(hue, theme), middle(hue, theme)
paintWash(canvas, theme, hue)
calmMotion()                   prefers-reduced-motion or body[data-animations="false"]
ringPhase(seconds, period), swell(seconds, period)
class Aura(box, { name, max, scale })   creates its own canvas as first child of box, draw(o), destroy() (loses the GL context, removes the canvas)
```
The own colour follows the accent: `oklch(.68|.60, clamp(C,.12,.19), H)`; accents without colour (C < .04) give a neutral light/dark silk. `auraHue` pushes the other hue at least 62° away from the accent. The shader, the fallback, `mapLevel`, `smooth` and all timing constants are taken over unchanged.

## Contract: SipPhoneRuntime (additions, everything old stays)
```
getState() adds: dialing: null | { target, at }        from dial() until a call exists or it failed
                 lastCall: null | { id, remote_party, direction, started_at, answered_at, ended_at, end_reason, seconds, outcome:'ended'|'cancelled'|'failed'|'missed'|'declined', message }
                 silenced: bool, ringStartedAt: performance.now() of the current ring series | 0
getLevels()      -> { theirs, mine } 0..1, mapped and smoothed (RMS of getFloatTimeDomainData, gate .004); one computation per frame for all readers
getTrace()       -> { step, samples:[[theirs, mine, muted], …] } of the running or last call; [] without own media
silence(on), dismissLastCall()
startMicTest()   -> { level(), stop() }   own getUserMedia with the chosen input, shared audio lease; refused during a call
playTestTone()   two short tones on the chosen output at the chosen volume
```
- The trace is sampled every 100 ms by a timer while the own media run and the call is active; above 36 000 samples neighbours are merged and `step` doubles. It is dropped with `dismissLastCall()` or the next call.
- `lastCall` is written in `refreshSIPPhoneState()` when the previous call is gone, from `recent_calls` by id. `hangup()` before an answer gives `cancelled`. A failed `dial()` gives a synthetic `failed` with the readable message.
- Request errors prefer `message` over the error code. Incoming tone: 660 Hz .22 s, then 880 Hz .30 s, every 1.8 s. A silenced call stays silent, also after a failed answer.
- The per-frame writes of `--sip-viz-*` are removed.

## Contract: DOM hooks (tests, harness, gadget)
`.sip-phone[data-sip-light][data-sip-view="keypad|recents|contacts"]`, `[data-sip-tab]` (three), `[data-sip-phone="target|search|volume"]`, `[data-sip-digit]`, `[data-sip-phone-action="settings|favorite|favorite-add|dial|backspace|answer|reject|hangup|mute|toggle-keypad|toggle-volume|toggle-audio|silence|enable-audio|again|done|clear-search|contacts-retry|configure|mic-test|test-tone|ringtone|close-sheet"]`, `[data-sip-favorite]`, `[data-sip-match]`, `[data-sip-row]`, `[data-sip-copy]`, `[data-sip-star]`, `[data-sip-more]`, `[data-sip-list]`, `[data-sip-filter]`, `.sip-scroll[data-sip-contacts-state="loading|ready|no-results|error|empty"]`, `.sip-call[data-phase="out|incoming|active|ended|failed"].is-open`, `[data-sip-block]`.
Shell: `#vd-sip-incoming` with `[data-sip-notice="answer|reject|open"]`, `#vd-sip-call-pill` with `[data-sip-pill="open|hangup"]`, `#vd-sip-phone-gadget > .vd-sip-gadget-grab` and `[data-sip-phone-gadget-host]`.
Nothing inside the app depends on ids, so window and gadget can run side by side.

Naming rule from the mock-up (`mock/src`), binding for markup, scripts and stylesheets:
- Component classes and ids `foo` become the class `sip-foo` (`.av` -> `.sip-av`, `#cname` -> `.sip-cname`, `#pad` -> `.sip-pad`, `svg.i` -> `.sip-i`, `svg.i .d` -> `.sip-i .sip-d`, `.app` -> `.sip-phone`, `.root` -> `.sip-root`). An element with class and id keeps both (`class="sip-iconbtn sip-gear"`). The in-call pad is `.sip-pad.sip-cpad`.
- State classes become `is-foo`: open, in-call, kp, keys, audio, muted, blocked, traced, observing, down, on, ghost, more-l, more-r, pre, long, missed, plain, unknown, fill, warn, bad, n0–n3, s1–s3 (`.call.kp.keys` -> `.sip-call.is-kp.is-keys`).
- Container names `sip-app`, `sip-call`, `sip-mic`; keyframes `sip-…`; custom properties `--sip-…` (`--win` -> `--sip-ground`, `--line` -> `--sip-line`), the short locals `--h --p --ah --top --rt --rm --tc --mc --x --y --v --fl --fr` stay.
- The mock-up page, strip, window, title bar and desk do not exist in the app.
- Every rule is scoped under `.sip-phone` (shared avatar, aura box and icon rules: also under `.vd-sip-incoming`, `.vd-sip-call-pill`; the app menu: `.sip-menu` on `document.body`).

## From mock-up to real data
- Skeleton once at mount, afterwards patched in place. A list is only replaced when its markup changed and keeps scroll position and focus.
- Phase: `dialing` or outbound before the answer = `out` (ring light only while the call really rings); inbound ringing = `incoming`; `active`; then `lastCall` as `ended`/`failed`, only in an instance that showed this call. Missed and declined calls close the pane.
- Inbound ringing with a non-manual route: no answer buttons, the note "handled by the configured SIP route".
- Full cover (`[data-sip-block]`): unavailable, insecure_context, disabled, browser_media_disabled, browser_media_restart_required, docker_advertised_host_required, not_registered (reason from `registration_error`, countdown from `registration_retry_at`). Dialling only blocked, lists stay usable: readonly, outbound_policy_migration_required, outbound_disabled — shown in the line below the field with a link to the configuration, the call button is `aria-disabled`.
- Missed badge: newer missed calls than the last look at Recents (`localStorage`, guarded).
- Observer: mute, keys, volume and audio are disabled and the pane says why; hang-up stays enabled.
- Notices inside the phone are its own toast; the desktop notification stays for errors of card and gadget and for calls that a configured route answers.
- Radii: keys 18, cards 16. Themes with a sharp design (amiga, cyberpunk, voxel-world, windows-xp, orbit, minimal, electronic-dreams) use `--vd-mat-card-radius`. Round controls stay round.
- Tokens: ground `--vd-mat-canvas-color`, raised `--vd-mat-card-color`, text `--vd-text`, second text = 68 % text on ground, lines = 9/17 % text, accent text = accent mixed with text, primary `--vd-mat-primary-*`, focus `--vd-accessibility-focus`. Call green `#17804a` and red `#d0353b` stay fixed (white on both ≥ 4.5:1).

## Tests
Rewritten on purpose with the same guarantees: comfort, clip, gadget and tab tests in `ui/desktop_sip_phone_test.go` and `ui/desktop_sip_phone_browser_test.go`. The stylesheet leaves `desktopAppMaterialsExempt`. New: number equality, call kinds, last call outcome and hue distance (one Node script).
