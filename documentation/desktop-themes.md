# Desktop Themes

The Virtual Desktop has sixteen themes. A theme sets the shell layout (taskbar or dock), the colour scheme, the icon set, the look of windows, menus and controls and, for some themes, subtle visual effects. Apps keep their own content and are painted from the theme's app materials, so their bars, sidebars, cards and buttons take on the look of the active theme.

This page covers choosing a theme, accessibility and the developer contract. The implementation rules live in `ui/AGENTS.md` (Desktop theme system) and `ui/js/desktop/apps/AGENTS.md` (App theme bridge contract).

## The Themes

| Theme | Shell | Scheme | Icon set | Accent | Look |
| --- | --- | --- | --- | --- | --- |
| Standard | Taskbar | Dark | Papirus | Your accent | Dark and focused, with a clear taskbar and a structured start menu. |
| Fruity | Dock and top menu bar | Light or dark | WhiteSur | Your accent | Bright and soft, with a floating dock and rounded windows. |
| Amiga | Taskbar and top menu bar | Light | Papirus | Fixed blue | Workbench 3.1 classic: grey bevels, blue title bars, a VGA pixel type, requester-style dialogs and no eased motion. |
| Cyberpunk | Taskbar | Dark | Papirus | Fixed yellow | Neon yellow and cyan on deep night blue, with sharp HUD frames. |
| Black Gloss | Centred taskbar | Dark | WhiteSur | Your accent | Piano black with glossy highlights. |
| Crazy | Taskbar | Light | Paper Theatre | Fixed pink | A living paper theatre of old engravings on loud paper, windows in stone picture frames that a giant foot stamps flat, a mouth with gold teeth as the taskbar and a symbol set of its own. |
| Lollipop | Dock and top menu bar | Light | Papirus | Fixed plum pink | Candy pastels, jelly-bean buttons and a sweet dock. |
| Organic | Taskbar | Dark | Papirus | Fixed brass | Walnut grain, brushed brass hardware and soft rounded shapes. |
| Electronic Dreams | Taskbar | Light | Night Sketchbook | Fixed blue ink | A living, hand-drawn dream machine on deep blue paper with a whale, a light bulb flower and a sheep counter, windows as sheets of drawing paper, a wooden ruler as the taskbar and a symbol set of its own. |
| Windows XP | Taskbar | Light | Windows XP | Fixed blue | Luna blue gradients, a green Start button, warm controls, balloon-style notifications, Luna caption bars on dialogs and a two-column Start menu. |
| Green Slime | Taskbar | Dark | Papirus | Fixed lime | Glossy lime drips, mossy frames and soft, squishy controls. |
| Voxel World | Taskbar | Light | Voxel Harbour | Fixed petrol | A live harbour city of small cubes that follows the clock from dawn to lantern light, ivory windows in stone and brass mouldings, a limestone taskbar with lanterns and ivy, and a symbol set of its own. |
| Orbit | Taskbar | Dark | Papirus | Fixed ice blue | A live 3D space scene behind the shell: a ringed gas giant, a turning space station, a courier ship and drifting ring ice, with calm graphite windows in front. |
| Dimension | Taskbar | Dark | WhiteSur | Ice blue | A glass trefoil winds around a mirrored sphere. A cut lens turns in the Start button and a chrome ornament reflects the pointer in the active title bar. |
| Giger | Taskbar | Dark | Mother of Pearl | Fixed amber | A live, photorealistic 3D dock of ribs, vertebrae and hoses in which a seamless white glider floats and mirrors the hall, pearl window hulls, a spine as the taskbar and a symbol set of its own. |
| Minimal | Taskbar | Light or dark | Papirus | Fixed ink | Paper or graphite, hairlines and typography, nothing else. |

"Your accent" means the Accent color setting applies. Its default, Theme color, keeps the theme's own colour: orange on Standard, blue on Fruity and teal on Black Gloss. Fruity's and Minimal's schemes follow their own Light/Dark setting.

## Choosing a Theme

- Open **Settings → Appearance**. Search by name or use the arrow keys to browse. The play button auditions a theme without saving it. Click the picture or press Enter or Space to apply the complete preset. Collapse the gallery to reach the individual settings.
- A selection sets the icon family, background for every space, theme cursors and matching sound. It clears per-space wallpaper overrides and preserves the sound and motion switches. You can customize each part afterwards. Reloading respects those changes.
- Standard uses *Group Shot* and Fruity uses *Aurora Glass*. Amiga adds a pixel landscape to *Slate*. Black Gloss adds lacquer contours to *Midnight*. Both backgrounds retain their simpler appearance with other themes.
- *Fractal Trip* is a WebGL shader and no longer belongs to a theme. Its still poster, `img/wallpapers/themes/fractal_trip.webp`, is the wallpaper's CSS background (`css/desktop-wallpaper-live.css`). It shows before the first frame and wherever WebGL is unavailable. With reduced motion or *Window animations* off, the shader draws one still frame at 23 s instead of animating.
- Lollipop suggests *Paper Waves*. While Lollipop is selected with that wallpaper, it shows its own candy version, `img/wallpapers/themes/paper-waves-candy.webp` (`css/desktop-theme-lollipop.css`), written by `node assets/desktop-wallpaper-lollipop/generate.mjs`; edit the generator, not the WebP.
- **Fruity appearance** and **Minimal appearance** (Light or Dark) appear only while their theme is selected. Minimal starts in Light. The other themes have a fixed scheme.
- **Accent color** (theme color, teal, orange, blue, violet or green) applies to Standard, Fruity and Black Gloss. Theme color is the default. The other choices are the same colour on all three themes. The remaining themes use their fixed accent and hide the row.
- The settings are `appearance.theme`, `appearance.theme_cursors`, `appearance.icon_theme`, `appearance.fruity_mode`, `appearance.minimal_mode`, `appearance.accent`, `appearance.wallpaper` and `appearance.wallpaper_by_space`. The UI saves them through `PUT /api/desktop/settings`.

Organic's *Forest* wallpaper is a misty conifer forest at dusk, with a low amber sun right of centre and the left edge kept dark for the desktop icons. It is the vector file `/img/wallpapers/themes/forest.svg` (set in `css/desktop-wallpaper-themes.css`), written by the deterministic generator `assets/desktop-wallpaper-forest/generate.mjs` (`node assets/desktop-wallpaper-forest/generate.mjs`); edit the generator, not the SVG.

## Accessibility

- **Reduced motion.** When the system requests reduced motion (`prefers-reduced-motion: reduce`), a global override ends every transition and animation at once: durations drop to 0 ms and animations run a single iteration. The shell also skips its window, menu and start-menu transitions, and the window acts of Crazy and Giger stop.
- **Window animations.** Settings, category **Windows**, *Window animations* (`windows.animations`) turns off theme animations and animated effects; themes with a static effect layer retain that layer. This setting also applies when the system asks for reduced motion.
- **Contrast.** Body text on the app and panel backgrounds, and muted text on the app background, are tested to a contrast ratio of at least 4.5:1 for every skinned theme. The app material pairs (see App materials) are tested the same way. Status colours (success, warning, danger, info) on the app and panel backgrounds, and the text on the accent (primary buttons), reach 4.5:1 in every theme, including Standard and Fruity and every accent preset.
- **Focus.** Keyboard focus shows a ring in every theme. Amiga draws a dashed black outline and Crazy a blue ring.
- **High contrast.** In high-contrast mode, window titles lose the skin's own ink, plate and shadow and use `CanvasText` on the `Canvas` title bar (`css/desktop-accessibility.css`).
- **Amiga window gadgets.** The Amiga skin keeps the authentic Workbench gadget layout (close far left, depth and zoom gadgets on the right) purely visually through CSS grid placement, so keyboard Tab order follows the DOM (AI, minimize, maximize, close; AI and maximize are omitted where a window lacks them) rather than the on-screen order, and the dashed black focus ring makes the focused gadget visible.
- **Windows XP Start menu.** The Luna-style Start menu uses two columns: the app list fills the left pane, with system links and categories stacked on the right. The CSS adapts the column widths on narrow screens while keeping each action reachable.
- **Sculpted controls.** Dimension renders the active window's ornament, control bezels and Start button in 3D. Move the pointer to shift their angle. Opening, restoring and snapping windows briefly animates the sculpture. Choosing another wallpaper keeps the local models. The matching wallpaper includes the larger scene. On mobile, with motion disabled or without WebGL, the same meshes appear as stills.
- **Theme motion.** The Crazy, Electronic Dreams, Giger, Green Slime, Voxel World and Orbit effects switch to a still rendering when *Window animations* is off or reduced motion is requested. The small ambient animations of the skins stop when *Window animations* is off, like every other theme animation: Amiga's drive LED, Cyberpunk's task cursor, Black Gloss' active-task dot, and Organic's firefly. The Windows XP, Green Slime and Voxel World skins keep their gradients, glossy surfaces and mouldings when glass polish is off.
- Touch: on a coarse pointer the global menu bar grows to 44 px and every tray control fills it; below 1024 px the window menus move to a second 44 px row and the bar is 88 px (`css/desktop-chrome.css`). Amiga sizes its gadgets from the bar height in its skin and keeps a single row.

## Developer Guide

### Matching cursors and sounds

Amiga, Cyberpunk, Black Gloss, Crazy, Lollipop, Organic, Electronic Dreams,
Windows XP, Green Slime, Voxel World and Orbit include original cursor artwork and
individual sound sets. Dimension and Giger have their own cursors and reuse existing sounds. In **Settings → Appearance**, **Theme cursors** (`appearance.theme_cursors`)
switches between the theme artwork and system cursors. There are twelve cursor
roles per theme, including text, links, drag, resize and busy states. High-contrast
mode and touch-only devices retain system cursors. App canvases and remote desktop
surfaces keep their own tool cursors. Standard, Fruity and Minimal retain system cursors.

In **Settings → Sound**, enable **UI sounds** (`sound.enabled`) to hear the feedback. Sounds remain
off by default. **Follow desktop theme** (`sound.theme` set to `desktop`) picks the matching
sound set. Standard, Fruity and Minimal use Crystal. Dimension uses Black Gloss and
Giger uses Workshop. The other eleven themes each use their own set. A named sound bank lasts until you choose
another bank or apply a complete desktop preset.

Six category switches decide which events may sound: **Window sounds** (`sound.windows`),
**Notification sounds** (`sound.notifications`), **Navigation sounds** (`sound.navigation`),
**File and dialog sounds** (`sound.files`), **Click feedback** (`sound.interface`) and
**Start sound** (`sound.startup`). Volume (`sound.volume`) applies to all of them. Each category row has
a **Preview** button that plays that category's events of the selected theme in
sequence, without enabling UI sounds. The theme card's **Preview** plays three sounds
(`window.open`, `notify.message` and `window.close`) without enabling UI sounds. The
start sound plays only when the browser allows audio without a click. Otherwise it is
skipped and never played later. A waveform follows each cue. Press the same button again
or Escape to stop. Changing volume keeps the preview playing.

| Theme | Cursor artwork | Sound character |
| --- | --- | --- |
| Amiga | Pixel steps, white outlines, orange inlays | Crisp 8-bit square and triangle notes in playful arpeggios, dry with a tiny slap echo |
| Cyberpunk | Angular neon-yellow pointers and cyan circuit details | A driven low pulse in stutter repeats, a small metal ping above it and faint static on closings |
| Black Gloss | Graphite and silver bevels | Slow dark glass swells played as dyads and triads, with a faint soft bell as halo |
| Crazy | Engraved scissors, a hand in a frilled cuff, a moustache for resizing and an alarm clock while waiting | Springy boings and a toy xylophone in whole-tone and Lydian leaps, with an occasional bubble pop |
| Lollipop | Rounded candy stripes and heart details | Quick music-box runs of celesta and kalimba tines, a glockenspiel on the top note and candy pops |
| Organic | Leaf silhouette with walnut and brass inlays | A plucked nylon string leads, with a breath of air and a water drop in a soft room |
| Electronic Dreams | A fountain pen, pencil-shaded hands, dimension arrows and a sleepy moon while waiting | Fast tine-bell arpeggios over a minor seventh chord, on a dark tape echo, with copper clicks and a slow synth bed under the start sound and notices |
| Windows XP | Classic pointer with blue and gold details | Electric-piano chords over a pad on the start sound, notices and dialogs, with a light chorus on the start sound and most notices |
| Green Slime | Glossy lime slime pointer | Clusters of viscous bubbles that sag before they rise, gel pops and a soft wet knock |
| Voxel World | Block-edged pointer in earth and green tones | Wooden block taps, stone ticks and dull earth knocks |
| Dimension | Silver point with a violet facet | Black Gloss, with glass notes and a short spatial tail |
| Giger | The pearl glider as pointer, thorn claws for resizing and an iris hatch while waiting | Workshop, with mechanical clicks, air and servos |
| Orbit | Ivory and steel arrow with a dark outline and a copper orbit ring | Soft tine and mellow synth tones over a pad, drifting whooshes, airlock hiss and quiet sonar pings |

Crystal (glass chimes, a breath of air and a bright but soft hall) is the set of Standard,
Fruity and Minimal. Wood (rosewood marimba phrases, woodblock taps and felt clicks), Analog
(detuned saw plucks with a sub, chorus and a short plate) and Water (clear drops and small drop
clusters in a wet, damped cave, with a low-passed wash) belong to no desktop theme. Choose
them by name in Settings. They have no cursor artwork.

`cursorTheme` and `soundTheme` on each registry descriptor own the pairing.
`core/cursor-runtime.js` applies versioned, local SVG cursor URLs with native
hotspots and keyword fallbacks. `css/desktop-cursors.css` preserves semantic
cursor roles without a pointer-following overlay or animation loop.
The 156 cursor SVGs, thirteen cursor preview sheets and eleven theme sound-set covers are original AuraGo artwork, generated
by `node scripts/build-desktop-cursors.mjs`; use `--check` to verify reproducibility.
The other five covers in `ui/img/themes/sounds/` pair instrument icons with the envelope
of each bank's `notify.message` cue. No third-party cursor artwork or sampled
operating-system sounds are included.

**Sound system.** The sound system has six layers. The sources are in
`ui/js/desktop/sound/`, and the lazy bundle `bundles/desktop-sounds.bundle.js` loads
them in this order:

- **Kernel** (`dsp-kernel.js`, `self.DesktopSoundDSP`): the seeded random generator,
  envelopes, oscillators, resonators, noise, filters, reverb, chorus, echo, saturation,
  loudness and true-peak meters, and the master stage. It knows no events and no themes.
- **Instruments** (`instruments.js`, `self.DesktopSoundInstruments`): fifteen models, each
  with a parameter specification. `glass` is struck or bloomed glass with a beat twin and
  an optional tap transient. `bar` is mallet-struck marimba, xylophone, glockenspiel,
  kalimba or woodblock. `bell` is FM bells, celesta and tines. `string` is plucked nylon,
  harp or muted strings. `analog` is a subtractive synth with unison, drift and a filter
  envelope. `chip` is an 8-bit pulse or triangle voice with bit depth, arpeggio and
  vibrato. `drop` is water drops and bubbles. `blip` is a short synth blip with glide and
  boing. `pad` is a slow detuned pad with shimmer. `metal` is struck plates, pipes and
  pings. `click` is a short mechanical click by material. `thud` is a short noise thump.
  `noise` is filtered white, pink or brown noise. `squelch` is a cluster of viscous
  bubbles, with an optional wet bed. `debris` is scattered grains: a wood knock, stone and
  earth. `glass`, `bar`, `bell`, `string`, `drop`, `blip`, `pad` and `metal` also take an
  `air` bed, a faint band-passed breath that follows the note.
- **Engine** (`sound-engine.js`, `self.DesktopSoundEngine`): the event catalogue
  (`EVENTS`, `ROLES`, `CATEGORIES`, `FX_ROLES`), theme validation, the theme registry
  and the render pipeline.
- **Theme data** (`theme-<id>.js`, one file per theme, sixteen in all): one
  `defineTheme` call with plain data. File names use dashes where the theme id uses
  underscores (`theme-black-gloss.js` for `black_gloss`).
- **Render host** (`render-host.js`): answers render requests inside a Worker and does
  nothing in a window.
- **Runtime** (`ui/js/desktop/core/sound-runtime.js`): the only part in the main bundle.
  It owns playback, settings, unlock, rate limits, the theme-effect gates, the Worker
  client, variants, the start sound, touch feedback and the public API.

The kernel, instruments, engine and theme files attach to `self`, so the same files run
in a window, in a Worker and in Node. `scripts/desktop-sound-bundle-parts.js` lists
them. The bundle builder and the Node tools read that list, and
`scripts/desktop-sound-loader.mjs` loads the files into Node in the same order.

**Events.** Every theme defines all 26 events. `ROLES` in `sound-engine.js` is the single
source for each event's category, loudness target, maximum length and number of variants.
The runtime's `EVENT_CATEGORY` and `EVENT_VARIANTS` mirror it, and `PREWARM_ORDER` sets the
order in which the variants are rendered after unlock.

| Event | Category | Target (LUFS) | Max length | Variants |
| --- | --- | --- | --- | --- |
| `session.start` | startup | −18 | 2.8 s | 1 |
| `notify.message` | notifications | −18 | 1.4 s | 1 |
| `notify.info` | notifications | −19 | 1.2 s | 1 |
| `notify.success` | notifications | −19 | 1.2 s | 1 |
| `notify.warning` | notifications | −18 | 1.2 s | 1 |
| `notify.error` | notifications | −18 | 1.2 s | 1 |
| `dialog.open` | files | −22 | 0.6 s | 1 |
| `dialog.confirm` | files | −21 | 0.7 s | 1 |
| `dialog.cancel` | files | −23 | 0.5 s | 1 |
| `window.open` | windows | −23 | 0.6 s | 3 |
| `window.close` | windows | −24 | 0.5 s | 3 |
| `window.maximize` | windows | −24 | 0.6 s | 3 |
| `window.minimize` | windows | −25 | 0.4 s | 3 |
| `window.restore` | windows | −25 | 0.4 s | 3 |
| `window.snap` | windows | −26 | 0.25 s | 3 |
| `window.deny` | windows | −23 | 0.35 s | 2 |
| `file.drop` | files | −23 | 0.5 s | 3 |
| `file.trash` | files | −23 | 0.5 s | 2 |
| `file.delete` | files | −22 | 0.6 s | 2 |
| `space.switch` | navigation | −25 | 0.6 s | 2 |
| `menu.open` | navigation | −28 | 0.2 s | 3 |
| `menu.close` | navigation | −30 | 0.15 s | 3 |
| `ui.select` | interface | −31 | 0.12 s | 3 |
| `ui.toggle.on` | interface | −31 | 0.12 s | 3 |
| `ui.toggle.off` | interface | −32 | 0.12 s | 3 |
| `ui.tick` | interface | −34 | 0.06 s | 3 |

The loudness target is the maximum momentary loudness, K-weighted after ITU-R BS.1770
(400 ms window), measured before the volume setting. The master gain brings each sound
to its target. The true-peak ceiling of −3 dBTP limits the gain, so a very short sound
can land below its target. That is intended: a tick should not carry the energy of a
chime. The maximum length includes the reverb tail. A longer sound is cut at its maximum
with a 15 ms fade-out. The gates measure the natural length, so a theme shortens its own
tails. A tail is trimmed where it falls 66 dB below the peak.

**Rendering.** Each note and layer is rendered by its instrument into a stereo mix. The
bus then applies drive, tone, chorus, echo and room, in that order. The master applies a
fourth-order low cut at 110 Hz, trims the tail, applies the length cap with its fade-out,
and sets the loudness target and the −3 dBTP ceiling. Every random value comes from a generator seeded by theme, event, variant
and note, so the same request always gives the same samples, at 48 kHz.

**Theme data.** A theme file makes one `defineTheme` call with plain data. A file may
define small local helpers that only build that data, such as Cyberpunk's stutter, Black
Gloss' dyads or Windows XP's chords. Nothing in a theme file uses randomness, the DOM or
Web Audio, and the engine validates the result. This excerpt of `theme-crystal.js` shows
the shape; the real file defines all 26 events.

```js
(function () {
    'use strict';
    self.DesktopSoundEngine.defineTheme({
        id: 'crystal',
        key: 81,                                  // tonal centre, a MIDI note (36 to 96)
        space: { size: 0.9, rt60: 0.85, damping: 7000, predelay: 0.012, mix: 0.24 },
        voices: {
            chime: { model: 'glass', t60: 0.9, beat: 0.55, attack: 0.004 },
            tick: { model: 'click', material: 'glass', tone: 5200, ring: 0.03 },
            air: { model: 'noise', color: 'pink', band: [2500, 7500], attack: 0.06, decay: 0.2 }
        },
        events: {
            'window.open': {
                notes: [{ v: 'chime', n: -5, t: 0, g: 0.9, pan: -0.15, t60: 0.3 }, { v: 'chime', n: 0, t: 0.085, g: 1, pan: 0.2, t60: 0.3 }],
                layers: [{ v: 'air', t: 0, g: 0.05, decay: 0.12 }],
                space: { size: 0.8, rt60: 0.4, damping: 7000, predelay: 0.01, mix: 0.2 }
            },
            'ui.select': {
                layers: [{ v: 'tick', t: 0, g: 1, tone: 3400, ring: 0.025 }],
                space: null
            }
            // ... the other 24 events
        },
        fx: {}
    });
})();
```

- `id` is one of the sixteen theme ids. `key` is the tonal centre as a MIDI note from 36
  to 96. A note's `n` is a semitone offset from it.
- `space` is the theme's room: `size`, `rt60`, `damping`, `predelay`, `mix` and `lowcut`,
  each checked against its range. It is required.
- `voices` maps a name to `{ model, ...parameters }`. Each parameter is checked against
  the model's specification: numeric ranges, enumerated values, pairs and lists.
- `events` holds the 26 events. A sound has `notes`, `layers` or both. Pitched voices go
  in `notes`, where `n` sets the pitch, and unpitched voices go in `layers`. The validator
  rejects the other way round. It also checks that each note's frequency is above the
  model's minimum, at most 12 kHz and, for a model with a ceiling, not above it. Only
  `string` has one: 4000 Hz, with a 54-cent allowance for detune. An item that starts
  within 0.01 s of the role's maximum length is rejected too.
- Each item has `v` (its voice), `t` (start in seconds), `g` (gain, 0 to 2), `pan`
  (−1 to 1), `dur` (length in seconds) and `detune` (cents). Any other key overrides a
  parameter of the voice for that item only, such as `t60` or `damp` in the excerpt.
- A sound may set `space` to an object that overrides the theme's room, or to `null` for
  a dry sound. It may also set `drive` (0 to 6), `tone` (`low` and `high` shelves of
  ±12 dB at 250 Hz and 5 kHz), `chorus` (`rate`, `depth`, `delay` and `mix`, with `depth`
  below `delay`) and `echo` (`time`, `feedback`, `tone`, `mix` and `spread`). The bus
  applies them in the order drive, tone, chorus, echo, room.
- `fx` holds the theme's effects (see *Effect sounds*). It is `{}` for a theme without
  effects.
- `defineTheme` runs `validateTheme`. In Node tests an invalid theme throws. In the
  browser it is logged once and skipped.

**Sound language.** Every theme follows the same grammar. Only the instruments, the key
and the room change.

- **Direction.** Opening, arriving and affirming gestures rise. Closing, leaving and
  declining gestures fall. The mirrored pairs (`window.open` and `window.close`,
  `window.restore` and `window.minimize`, `menu.open` and `menu.close`, `dialog.confirm`
  and `dialog.cancel`, `ui.toggle.on` and `ui.toggle.off`) share their pitch material and
  differ in order, timing or decay. The gates check that each pair renders differently.
- **Size.** `window.maximize` is the open gesture made wider. `window.snap` is one dry
  tick, the shortest window sound.
- **Notices.** Info is two rising notes. Message is the theme's signature motif, usually
  three notes. Success rises and resolves on the key. Warning repeats one note and does not
  resolve. Error is two falling notes, usually a tritone apart, with a soft attack, never a
  buzzer.
- **Deny, files and space.** Deny is a short, muted, low gesture, usually with a knock.
  Drop is a soft, low, damped landing. Trash is a short falling flick with a little noise.
  Delete is lower and more final than trash. A space switch is a short swell of the
  theme's texture.
- **Touch.** Toggle is a two-tone tick, up for on and down for off. Tick is the shortest
  click. Select is a soft press.
- **Start.** A short gesture of several notes that states the message motif in the theme's
  fullest room.
- **Harmony.** All tonal content uses the theme's key and scale.
- **Spectrum.** Main energy lies between 250 Hz and 5 kHz, nothing sits below 110 Hz, and
  the highs are restrained. Tonal attacks are mostly 1 to 8 ms; pads, swells and breathy
  notes take longer. Ticks are shaped transients, never single-sample clicks.

**Variants.** Frequent events have two or three variants (see the table). The runtime
plays them round-robin and never the same variant twice in a row. A variant differs only a
little: a small change of tuning, mallet or strike hardness by up to ±0.08 on the models
that have it, a timing offset of up to ±2 ms, a different noise seed and a level within
±0.4 dB. The level change
is applied after mastering, so it cannot break the loudness gate. A peak-limited sound only
gets a lower level. Notices, dialogs and the start sound have one variant, so their
signature sound is always identical. Theme effects have their own variant names.

**Playback and rate limits.** A shell sound goes from its category gain to the master gain
(the volume setting, squared), then through a safety limiter (threshold −2 dB, ratio 12,
attack 3 ms, release 120 ms) to the output. Mastered sounds peak at or below −3 dBTP and
pass the limiter untouched; the limiter only catches overlaps. Each shell event starts at
most once per 70 ms, and at most six voices start in any 250 ms. `ui.*` events have their own
gap of 40 ms per event and do not count against the six voices. Notices in one burst are
thinned, so that at most two play within 120 ms of the first. Previews skip the category
switches and play to the master gain. Each window plays near its on-screen position.
Minimize and restore follow the path to or from the launcher when motion is enabled.
Older gestures fade over 14 ms once two window voices or one interface voice are
already playing. Notifications and theme effects have independent limits.

**Late sounds and the start sound.** A shell sound whose buffer arrives later than its
category's limit after it was requested is not played. The limits (`LATE_MS` in
`core/sound-runtime.js`) are 800 ms for notifications, 400 ms for files and dialogs, 200 ms
for windows, 150 ms for navigation and 120 ms for interface sounds; any other category
falls back to 150 ms. Notices and dialogs tolerate a cold cache, for example just after
sounds are switched on, after a theme change or after the first unlock, while window, menu
and touch sounds must stay tight. The buffer stays cached either way. Previews start
after the first render, prepare one more cue ahead and leave the active bank cached.
Theme effects follow their own expiry rule (see
*Effect sounds*).

`session.start` is requested once per page load, after the session restore and the
initial app open (`sdk-events-bootstrap.js`). It plays only if the audio context runs
without a user gesture at that moment (the runtime waits up to 200 ms for it to resume)
and its buffer is ready within 1.5 s. Otherwise it is skipped and never plays later on a
click. `DesktopSounds.inspect().startSound` reports `played`, `skipped-off`,
`skipped-autoplay` or `skipped-late`.

**Rendering in a Worker.** Renders run in a Web Worker,
`/js/desktop/bundles/desktop-sounds.bundle.js`, which is created on first need: sounds
enabled and unlocked, or a preview. A request is `{ id, theme, event, variant }`. The reply
carries the two channel buffers as transferables and the measured values. One render runs
at a time, and each sound is cached per theme, event and variant. A category switch keeps
the cache. A theme change drops the cache and the queued renders.

If the Worker cannot be created, reports an error, or does not answer the first request
within 4 s, the runtime loads the same bundle into the page and renders on the main
thread, one sound per task. `DesktopSounds.inspect().renderer` reports `worker` or `main`.
After unlock the runtime prewarms the active theme: variant 0 of every event in priority
order (window and menu sounds first, notices and the start sound last), then the other
variants. A sound that is needed before its buffer exists moves to the front of the queue.
Turning sound off, `pagehide` and the end of authentication stop renders, drop the queue
and terminate the Worker. `DesktopSounds.renderEvent(theme, event, variant)` resolves to
the measured values of one sound and is used by the browser tests.

**Touch feedback.** Delegated listeners in the runtime (capture phase, on `document`)
play the **Click feedback** category.

- `change` on a shell switch plays `ui.toggle.on` or `ui.toggle.off`. The switches are the
  Settings checkboxes (`.vd-switch > input[type="checkbox"][data-setting-key]`) and the
  Quick Settings checkboxes (`data-quick-setting` and `data-quick-dnd`).
- `input` on a shell range slider plays `ui.tick`, at most once every 45 ms. Its playback
  rate follows the slider position within ±1 semitone. The sliders are
  `input[type="range"].vd-setting-range[data-setting-key]` and the Quick Settings range
  inputs.
- `click` on a dock or taskbar button plays `ui.select`. The buttons are
  `#vd-taskbar-apps .vd-dock-button` and `#vd-taskbar-apps .vd-task-button`. Keyboard
  activation also fires `click`.

An element with `data-sound="off"`, or an element inside one, makes no sound, and neither
does a disabled control. Apps are not touched: they add no click sounds of their own. A few
apps call `desktopSound` for completed actions, such as a deleted file.

**Notices.** `showDesktopNotification` chooses the notice from the payload. MeshCore
messages play `notify.message`. `error` plays `notify.error`, `warning` and `warn` play
`notify.warning`, and `success` plays `notify.success`. Anything else plays `notify.info`.
The type is compared case-insensitively.

**Effect sounds.** Voxel World, Green Slime and Orbit also have sounds that their desktop
effect asks for by name, not shell events: `window.fracture` and `window.impact`
(Voxel World; `wood`, `stone` or `earth`), `slime.pop` and `slime.snap` (Green Slime;
`small`, `medium` or `large`) and `orbit.ping` (Orbit; `small`, `medium` or `large`).
A theme defines them in its `fx` block as `fx[event][variant]`, each one a sound with
the same `notes` and `layers` as a shell event. The effect only calls
`DesktopSounds.play(event, { variant | material, strength, pan })` (`strength` 0 to 1,
`pan` -1 to 1) and `core/sound-runtime.js` decides whether anything is heard. It plays
them only when UI sounds are on and unlocked, the event's category is on (**Window sounds** for
the Voxel World and Green Slime sounds, **Navigation sounds** for `orbit.ping`), the effective
sound theme is the owning theme, the page is visible, no session restore runs and the
call is not a preview. Calls within 75 ms (Voxel World) or 80 ms (Green Slime and Orbit)
merge into the loudest one, and a call that is older than 240 ms by the time its sound is
rendered is dropped. Each sound is rendered on first use and cached per theme, event and
variant, so the full bank is never rendered for it. `inspect().themeFx` counts requests,
plays, rate-limited and expired calls per family.

- **Sound design.** The effects use the shared instruments and the sound language, with
  one set per material or size. `window.fracture` is built from `debris` grains (wood,
  stone or earth), with stone clicks in the wood variant and grit noise in the earth
  variant. `window.impact` is a woodblock tap with wood grains (wood), a stone click with
  stone and earth grains (stone), and an earth click with grit and earth grains (earth).
  `slime.pop` is a `drop` bubble with a short noise smack, and `slime.snap` is a short
  `squelch` strand with the same smack. `orbit.ping` is a `blip` sonar in three sizes,
  at semitone offsets 12, 7 and 0 from the key, each with its own echo of 0.12, 0.17 and
  0.20 s. The maximum lengths are 0.7 s (Voxel World), 0.3 s (Green Slime) and 1.0 s
  (Orbit).
- **Levels.** Each effect is mastered to the window level (−23 LUFS). At playback the
  runtime scales it by `strength` to the power 0.85, times the gain of its event: 0.52
  for Voxel World, 0.40 for a pop, 0.42 for a snap and 0.38 for an Orbit ping. At full
  strength a pop sits about 8 dB under a window sound. The power curve makes weak calls
  slightly louder than a linear scale would. The master volume and the category of the
  event apply as usual.
- **Rate limits.** Calls within the merge window are merged, and a merged call expires
  after 240 ms. Voxel World plays at most four effect sounds per second, at least 190 ms
  apart. Green Slime pops are at least 350 ms apart, snaps at least 900 ms apart, and at
  most three Green Slime sounds play in any 2 s. Orbit pings are at least 350 ms apart, and
  at most three Orbit sounds play in any 2 s.
- **Room.** Effects use no room reverb. A theme cannot give an effect a `space`, and the
  engine applies no room to an effect. An effect may carry its own short `echo`, which the
  Orbit ping uses.

**Tools and tuning.**

- `npm run test:desktop-sounds` runs three Node scripts in order.
  `scripts/test-desktop-sound-dsp.mjs` holds the kernel unit tests: the seeded generator,
  the pitch and decay of the modal and string models, filters, loudness, true peak, the
  master and the reverb and echo tails. `scripts/test-desktop-sound-instruments.mjs`
  holds the contract tests of every model: parameter defaults, length, finite samples, a
  start at zero, determinism and the pitch of the tonal models.
  `scripts/test-desktop-sounds.mjs` holds the measured gates. They render every event and
  variant of every theme, and every effect variant, and assert the following. The catalogue
  has 26 events, each with a known category and 1 to 3 variants, and all 16 themes register.
  Validation rejects broken definitions, including a note above a model's frequency
  ceiling (`string`, 4000 Hz) and an item that starts within 0.01 s of the role maximum.
  Loudness lies within ±0.5 LU of the target. A
  peak-limited sound lies at most 0.5 LU above the target and at most 3 LU below it. The
  reported loudness matches a separate measurement. True peak is at or below −3 dBTP. The
  natural length is within the maximum. The first and last samples are zero, and there is
  no DC offset. Energy below 90 Hz is at least 30 dB under the total. Rendering is
  deterministic. Variants are distinct from each other and differ by at most 1 LU. Mirrored
  pairs differ within a theme, and in a full run no two themes render identical audio for an
  event. A theme renders
  within 6000 ms (`DESKTOP_SOUNDS_THEME_BUDGET_MS` overrides it). `--theme <id>[,<id>]`
  runs the gates for the named themes only, without the cross-theme checks.
- `node scripts/render-desktop-sounds.mjs --theme <id> --out <dir> [--event <id>]
  [--variant 0|name|all] [--json]` writes one 24-bit WAV per sound (`<event>.v<n>.wav`, and
  `<event>.<name>.wav` for effects), a contact sheet of every event in sequence
  (`<theme>-contact-sheet.wav`) and `levels.json` with the measured values. `--theme all`
  renders every theme. `--json` prints the level table as JSON.

The gates prove levels, lengths and cleanliness. They do not prove how a theme sounds: its
character is judged by listening, by rendering its contact sheet and key events, checking
them against the sound language and the theme's identity, and changing the theme data,
never the core, until they fit. During the rewrite each theme was also checked with an
audio listening model, for how procedural it reads and for how similar the same event
sounds in related themes.

**Design limits.** These limits came up while the themes were written.

- Nothing sits below 110 Hz, and the gate requires energy below 90 Hz to be at least 30 dB
  under the total. A very short note below roughly 200 to 260 Hz therefore fails, so short
  low sounds are not possible, and low themes sit higher than their names suggest.
- Maximum lengths include the echo and reverb tails, which are trimmed at −66 dB. Echo
  feedback above about 0.1 to 0.2 only fits notices, dialogs and the start sound.
- Themes of one family (chimes, wood, synth, drops) must be kept apart by articulation and
  texture, not only by instrument, because the shared sound language fixes the direction
  of every gesture.

### Architecture

1. `DESKTOP_THEMES` in `ui/js/desktop/core/theme-runtime.js` describes every theme. `desktop.DesktopThemeIDs()` in `internal/desktop/themes.go` lists the same ids and is the allowed value list of `appearance.theme`.
2. `applyDesktopSettings()` in `ui/js/desktop/core/desktop-foundation.js` calls `applyDesktopThemeAttributes()`, which sets `data-theme`, `data-shell`, `data-scheme` and `data-polish` on `<body>`.
3. CSS keys off these attributes: `[data-theme]` in the skins, the app material files and the shell-overrides bridge, `[data-shell]` in the layout rules (`desktop-base.css`, `desktop-windows.css`, `desktop-chrome.css`), and `[data-polish]` in `desktop-polish.css`.
4. JavaScript asks the capability helpers (`shellLayout()`, `themeUsesGlobalMenu()`, `themeScheme()`, `themeMotionMs(kind)`, `themeIconFamily()`) and never compares a theme id. Apps read `document.body.dataset.scheme`.
5. `syncDesktopThemeFx()` starts or stops the effects of an `fx` theme.

Layering in `ui/css/desktop-shell.bundle.css`: the shared shell files (`desktop-base.css` carries the Standard and Fruity core tokens), then `desktop-shell-overrides.css` (the `--vd-theme-*` bridge), `desktop-chrome.css`, `desktop-wallpaper-live.css`, `desktop-wallpaper-themes.css` (the locally packaged theme wallpapers: Crazy, Electronic Dreams, Windows XP, Green Slime, Voxel World, Orbit, Forest, Dimension, Giger and Minimal), the skins `desktop-theme-amiga.css`, `-cyberpunk`, `-black-gloss`, `-crazy`, `-lollipop`, `-organic`, `-electronic-dreams`, `-windows-xp`, `-green-slime`, `-voxel-world`, `-orbit`, `desktop-sculpture.css`, `-dimension`, `-giger` and `-minimal`, then `desktop-materials.css` and the fourteen app material files `desktop-materials-<id>.css` in the same order (see App materials), then `desktop-cursors.css`, `desktop-polish.css` and last `desktop-accessibility.css`. `scripts/build-ui-bundles.js` assembles this bundle and the `desktop-theme-fx` bundle.

### Body attributes

| Attribute | Values | Used by |
| --- | --- | --- |
| `data-theme` | theme id | skin files, app material files and the `.desktop-body[data-theme]` bridge |
| `data-shell` | `taskbar`, `dock` | layout rules and `shellLayout()` |
| `data-start-menu` | `classic`, `xp` | theme-specific Start menu structure; XP supplies a two-column layout |
| `data-scheme` | `light`, `dark` | apps (Code Studio editor, CYD Creator code, Layerling, Leafy) |
| `data-polish` | `on`, `off` | `desktop-polish.css` gate, from `glassPolish` |
| `data-fruity-mode` | `light`, `dark` | Fruity rules |
| `data-accent` | `theme`, `teal`, `orange`, `blue`, `violet`, `green` | accent palette in `desktop-base.css`; `theme` has no rule, so the theme's own colour applies |
| `data-animations` | `true`, `false` | every theme animation and the effects (*Window animations*) |

### Descriptor Reference

Each `DESKTOP_THEMES` entry is one `Object.freeze({ ... })` line with these keys in this order. The registry test parses the file as text, so keep single quotes and the key order.

| Key | Values | Meaning |
| --- | --- | --- |
| `id` | `^[a-z][a-z0-9_]*$`, not `light` or `dark` | `appearance.theme` value, `data-theme`, skin file name (`_` becomes `-`) and keyframe prefix |
| `labelKey`, `descKey` | desktop locale keys | card title and description |
| `scheme` | `light`, `dark` | colour scheme; must equal the skin's `color-scheme` |
| `schemeSetting` | empty, `appearance.fruity_mode` or `appearance.minimal_mode` | the setting that picks the scheme; shows the light/dark row, labelled for the theme (Fruity appearance, Minimal appearance). A skin of such a theme also needs a dark root rule (see Token Contract) |
| `shell` | `taskbar`, `dock` | layout; `dock` requires `globalMenu: true` |
| `startMenu` | `classic`, `xp` | Start menu presentation; XP adds a branded header and right-hand links/categories |
| `globalMenu` | boolean | top menu bar; read by `themeUsesGlobalMenu()` |
| `iconTheme` | `papirus`, `whitesur`, `windows_xp` | icon set paired on selection (`appearance.icon_theme`) |
| `iconFamily` | `standard`, `fruity` | mini action-icon sheet (`refreshMiniIconTheme()`) |
| `accent` | `user`, `fixed` | `user` shows the accent row and follows the user accent; `fixed` needs the fixed-accent tokens on the root |
| `glassPolish` | boolean | `data-polish` on or off |
| `fx` | boolean | loads the lazy effects bundle for the theme |
| `staticFx` | boolean | keeps a theme effect module mounted when animations are disabled; the module receives `options.motion: false` to render its still form |
| `wallpaper` | an `appearance.wallpaper` value | suggested wallpaper (`followThemeWallpaper()`) |
| `thumb` | `/img/themes/<id>.svg` | picker thumbnail |
| `cursorTheme` | cursor artwork directory id, or empty | themed cursor set; empty keeps system cursors |
| `soundTheme` | registered sound set id | sound set used by **Follow desktop theme** |
| `motion` | eight keys in ms, 20 to 800: `open`, `close`, `minimize`, `restore`, `menuOpen`, `menuClose`, `startOpen`, `startClose` | fallback timers of `animateThen` via `themeMotionMs(kind)`; an unknown kind gets 160 ms |

### Token Contract

Every skin root (`.desktop-body[data-theme="<id>"]`) defines:

- `color-scheme`, equal to the registry `scheme`.
- Core `--vd-*` tokens: surfaces, text, borders, shadows, window radius and UI font.
- The 17 `--vd-theme-*` bridge tokens: app and panel backgrounds, chrome, overlay, controls, borders, muted text, accent soft and border, radii, panel and modal shadows, blur.
- `--vd-chrome-highlight`, `--vd-chrome-ring` and `--vd-chrome-hairline`.
- The `--ds-*` colour, blur, surface and elevation tokens.
- The status text colours `--ds-color-success-fg`, `--ds-color-warning-fg`, `--ds-color-danger-fg` and `--ds-color-info-fg`: opaque `#rrggbb`, at least 4.5:1 on `--vd-theme-app-bg` and `--vd-theme-panel-bg`. Light themes need dark variants; the shared defaults are tuned for dark panels.
- `--vd-accent-contrast`: the text colour on the accent, required on every theme root and at least 4.5:1 on a fixed accent. A user-accent skin sets an ink that reads on the default accent and every accent preset (all presets are light, so a dark ink).
- App interiors: an app that paints on the accent exposes a token on its root and a fixed-accent skin overrides it in an "App tokens" rule of its skin file: Video Studio `--vs-accent-strong` and `--vs-accent-hover` on `:is(.vs-app, .vs-toolbar)`, because its header stands in the title bar (cyberpunk and organic set both). Code Studio and Mission Control need no skin rule: the first takes `--vd-accent-contrast` of the theme, the second mixes `--mc-accent-ink` and `--mc-danger-ink` from the accent, the danger red and `--vd-text`, with the danger share lowered under `[data-scheme="light"]`.
- For `accent: "fixed"`: `--vd-accent`, `--vd-accent-r`, `--vd-accent-g`, `--vd-accent-b` and `--vd-accent-glow`. Skins of user-accent themes must not set them. Standard and Fruity hold their own colour in `desktop-base.css`; the `data-accent` rules that follow them there replace it.
- Contrast: `--vd-text` on `--vd-theme-app-bg` and `--vd-theme-panel-bg`, and `--vd-theme-muted` on `--vd-theme-app-bg`, at least 4.5:1, with opaque `#rrggbb` app and panel backgrounds.
- Dark root rule, for a theme with a `schemeSetting`: the skin also has a plain rule `.desktop-body[data-theme="<id>"][data-scheme="dark"]` that sets `color-scheme: dark`. That rule may set the root-only tokens (`color-scheme`, `--vd-theme-app-bg`, `--vd-theme-panel-bg`, `--vd-text`, `--vd-theme-muted`, `--vd-accent`, `--vd-accent-contrast` and the four status colours). The contract merges it over the root rule and measures its contrast and scheme the same way. Those tokens set in any other rule fail the contract. Minimal is the skin with this rule; Fruity has no skin file.

Standard and Fruity have no skin file. Their core tokens live in `desktop-base.css` and their `--vd-theme-*` bridge in `desktop-shell-overrides.css`. For `--vd-accent-contrast`, Standard uses `#0c1016` and Fruity dark `#0d0f14` on their bright accents, Fruity light uses the deeper `#0066cc` accent with white, and the accent presets carry `#0c1016`, which a skin root rule overrides. The contract tests check skins only; `TestDesktopThemeTokenContrastBrowser` measures the computed tokens of every theme, these two included.

### App materials

Apps are painted from the app materials of the active theme. Before this layer, every app took its interior from three or four flat bridge colours (`--vd-theme-app-bg`, `--vd-theme-panel-bg`, `--vd-theme-chrome-bg`, `--vd-theme-control-bg`, `--vd-theme-border`). The skins styled the shell and the window frame, so the themes differed outside the windows and looked alike inside them. A material is a set of `--vd-mat-*` custom properties that a theme defines on its body. Each region of an app (bar, sidebar, card, well, field, button, selection) takes its background and edge from one of these tokens. The shell and the window frame are still styled by the skin. The design, the intended look of each theme and the reasons for the vocabulary are in `docs/superpowers/specs/2026-10-31-desktop-app-materials-design.md`.

**Files.**

- `ui/css/desktop-materials.css`: the vocabulary comment, the defaults on `.desktop-body`, and the Standard and Fruity sets (light and dark).
- `ui/css/desktop-materials-<id>.css`: one file for each other theme, with dashes in place of underscores: `amiga`, `cyberpunk`, `black-gloss`, `crazy`, `lollipop`, `organic`, `electronic-dreams`, `windows-xp`, `green-slime`, `voxel-world`, `orbit`, `dimension`, `giger` and `minimal`. Minimal's file holds its dark set as a second rule.

The fifteen files are loaded with the shell bundle after the skins (see Layering above), so the tokens exist in every theme.

**Vocabulary.** Every name starts with `--vd-mat-`.

| Group | Tokens | Meaning |
| --- | --- | --- |
| Surfaces | `canvas`, `bar`, `side`, `card`, `well`, `field`, `btn`, `primary`, `selected`, each as `-color` and as the background (`--vd-mat-bar-color` and `--vd-mat-bar`) | `-color` is the opaque base colour that the contrast tests measure. The background is the full `background` value, which may layer gradients or SVG patterns over the base colour. Canvas: app root and work area. Bar: headers, toolbars, tab and status bars, rulers. Side: sidebars, libraries, nav rails, inspectors. Card: cards, tiles, grouped panels, in-app dialogs. Well: recessed editors, timelines, tables and list scrollers. Field: inputs, selects, textareas. Btn: default buttons. Primary: call-to-action buttons. Selected: selected rows, pressed toggles and active tabs. |
| Edges and shapes | `bar-edge`, `side-edge`, `well-shadow`, `card-border`, `card-radius`, `card-shadow`, `field-border`, `field-radius`, `field-shadow`, `btn-border`, `btn-radius`, `btn-shadow`, `primary-border`, `primary-shadow`, `selected-edge` | `box-shadow` values for bars, sides, wells, fields, buttons, primary and selection. Border colour, radius and shadow for cards, fields and buttons. |
| Controls and states | `btn-hover`, `btn-text`, `primary-hover`, `primary-text`, `selected-text`, `hover` | Hover backgrounds, text on buttons, primary and selection, and the translucent hover fill of rows and items. |
| Lines and type | `divider`, `rule`, `heading-font`, `heading-weight`, `heading-color`, `heading-tracking`, `heading-transform`, `label-font`, `label-color`, `label-tracking`, `label-transform`, `mono-font`, `accent-2`, `glow` | 1 px separators and region borders. `rule` is an optional decorative line as a background image. Titles and section headings, small labels and column captions, monospace readouts, a secondary signature colour, and the `box-shadow` glow of active elements (`none` where the theme has no glow). |

**Defaults.** The `.desktop-body` rule in `desktop-materials.css` derives every token from the existing bridge: canvas from `--vd-theme-app-bg`, bar and side from `--vd-theme-chrome-bg`, card from `--vd-theme-panel-bg`, field and button from `--vd-theme-control-bg`, primary from `--vd-accent` with `--vd-accent-contrast` as text, selected from `--vd-theme-accent-soft`, labels from `--vd-theme-muted`, headings from `--vd-text`. The defaults have no shadows, gradients or glow. They are a baseline only: the contract test requires each theme to set every token itself, so no theme relies on them.

**Rules for material files.**

- Selectors start with `.desktop-body` (the defaults) or `.desktop-body[data-theme="<id>"]`. The dark sets of Fruity and Minimal add `[data-scheme="dark"]`. Rules are plain: no rule may sit inside an at-rule.
- Declarations are custom properties only. The one at-rule allowed is `@font-face`, whose family name starts with `Desktop Theme ` (for a font under `/fonts/`). No `!important`, no `animation` or `transition`, no `@keyframes`, no `@import`.
- URLs are `/fonts/` files or `data:image/svg+xml` patterns, and nothing else. A pattern is at most 4096 bytes and contains no script, `foreignObject`, `javascript:` or external address; the SVG and xlink namespace URLs are the only `http` addresses allowed. Prefer CSS gradients.
- Each background token ends with `var(--vd-mat-<x>-color)`, so the base colour is its last layer. The base colour is an opaque `#rrggbb`. In a user-accent theme it may be built from `var(--vd-accent)`. Gradients and patterns go underneath it and stay faint where text sits: the spec suggests white overlays up to .10 alpha on dark bases, black up to .12 on light bases, and patterns up to .12 alpha. Strong decoration goes on edges (rims, rails, studs, bands of 2 to 4 px).
- At most 260 lines per file.
- Contrast is measured at 4.5:1 on the base colours, not on the layers. `--vd-text` and `--vd-theme-muted` come from the skin.
  - `--vd-text` on the canvas, bar, side, card, well, field and button colours.
  - `--vd-theme-muted` on the canvas, bar, side and card colours.
  - `--vd-mat-btn-text` on `--vd-mat-btn-color`, `--vd-mat-primary-text` on `--vd-mat-primary-color`, and `--vd-mat-selected-text` on `--vd-mat-selected-color`.
  - `--vd-mat-heading-color` and `--vd-mat-label-color` on the canvas and card colours.
- User-accent themes (Standard, Fruity and Black Gloss) are not measured for a colour built from `var(--vd-accent)`. User-accent themes either pair the raw accent with `--vd-accent-contrast` or a white-lightened accent with a dark ink literal; the contract test checks both.

**Adopting the materials.** An app stylesheet follows these rules.

1. Give each structural region a role: canvas, bar, side, card, well, field, btn, primary, selected (pressed, active or selected state), hover, heading, label or divider.
2. Paint with the token and keep the old value as the fallback:

   ```css
   .example-sidebar {
       background: var(--vd-mat-side, var(--ss-panel));
       box-shadow: var(--vd-mat-side-edge, none);
       border-color: var(--vd-mat-divider, var(--ss-border));
   }
   ```

3. When one app alias feeds several roles, define role aliases on the app root. Synth Studio (`ui/css/desktop-app-synth-studio.css`, `.ss-app`) does this: `--ss-canvas`, `--ss-bar`, `--ss-side`, `--ss-well`, `--ss-card`, `--ss-field`, `--ss-line` and `--ss-hover` each read their token with the old value as fallback, and the rules use those aliases.
4. Colour maths uses only `-color` tokens: `color-mix(in srgb, var(--vd-mat-card-color, var(--ss-panel)) 90%, #000)`.
5. Text on a primary or selected surface uses `--vd-mat-primary-text` or `--vd-mat-selected-text`. Headings and labels take the type tokens (family, weight, colour, tracking and transform). Font sizes do not change.
6. Geometry does not change. A radius may come from a token only on a card, field or button that already had one.
7. Semantic colours (success, warning, danger, record, track and chart colours), dark media surfaces (video, camera, terminal, 3D and game canvases) and the exclusions in `ui/js/desktop/apps/AGENTS.md` ("App theme bridge contract") keep their own colours.
8. Surface tokens are layered values, so they go in the `background:` shorthand. Do not set `background-size` or `background-repeat` after them in the same rule: the material layers carry their own sizes and repeats, and a longhand resets all of them. `background-color` takes only `-color` tokens.
9. App CSS and JS do not select on `[data-theme…]` and do not use a theme id. Do not add `!important`.
10. Existing test markers stay. If a marked line changes, keep the marker text inside the new line, or update the marker in the same change. `TestDesktopEverydayAppsUseThemeBridge` in `ui/desktop_theme_consistency_test.go` checks a list of marker strings.

**Shared bridge.** `ui/css/desktop-app-common.css` forces no role on the regions that apps paint themselves. Every app paints its own bars, sides, fields, buttons, cards, dialogs and roots in its own stylesheet, so its role wins. The file keeps these groups:

- A zero-specificity `:where()` default for those regions: the text colour, and the border colour of the whole-app containers, displays and chips. The group lists the regions, so the marker strings that `TestDesktopEverydayAppsUseThemeBridge` checks stay in the file. Plain inputs inside the dialog roots take the field material as a zero-specificity fallback.
- The modal overlay backdrops: `--vd-theme-overlay-bg` under `!important`, and `--vd-theme-overlay-blur`.
- The alias groups (`--cam-*`, `--cs-*`, `--nc-*`, `--nm-*`, `--hp-*`, `--gm-*`, `--oscad-*`, `--chess-*`, `--sw-*`) of the apps that map their own tokens to the bridge, under `!important`.
- The SDK toast (`.ad-toast`) as a card, under `!important`. It is the one dialog no app paints.
- Shared geometry: toolbar padding and gap, control height and button type size, and the button radius and shadow for `.vd-tool-button`, `.vd-button`, `.fm-btn` and office toolbar buttons. Generic `.vd-toolbar` and `.office-toolbar` take the bar material. The Settings pane drops its box shadow.

Do not add a selector of an app that paints itself to a bridge group: a bridge rule outranks the app's own class rule and its role would lose. The bridge sets no row or navigation radii, so the apps' own radii apply. The skins do not paint the Settings app. Its regions come from the materials, Minimal's switch tracks read the material tokens, and the Organic wood panes and the Fruity Settings glass and blue-wash rules are not in the skins.

**Adoption status.** Every stylesheet an app loads adopts the tokens, except the exceptions in `desktopAppMaterialsExempt` (`ui/desktop_app_materials_test.go`, each with its reason): vendor CSS (xterm, cm-chessboard, highlight.js) and the theme-independent skins Radio (`radio.css`), RTL-SDR, TeeVee, Galaxa, Retro Games, Minigolf and the Home Assistant switchboard cabinet, plus `go2rtc-source-form.css`, which has no painted region (see `ui/js/desktop/apps/AGENTS.md`). Quick Connect (`desktop-app-quick-connect.css`) is exempt because it is a dark console deck in every theme whose only theme input is the accent, used as its HUD colour, and its phosphor switch can fix that colour to Green, Amber or Ice. Kaggle, the QR dialog and the GOG source panels adopt the tokens too.

**Accent ink and semantic text.** Standard, Fruity and Black Gloss take the user's accent, so text on the accent needs ink that holds 4.5:1 on every preset. Fruity sets `--vd-accent-contrast` to a dark navy ink in `desktop-base.css` (`#0d0f14` in dark mode; light mode keeps the `#fff` default); white measures 3.65:1 on the default `#0a84ff` and under 2.5:1 on the presets. The two pairings allowed on user-accent surfaces are under *Rules for material files*. Success, warning, danger and info text that sits on the light themes' panels mixes about 20 % of the semantic colour into `--vd-text` through `light-dark(color-mix(…), <old colour>)`, so the dark themes keep their colours.

**Material character per theme.** The table describes the files as shipped.

| Theme | Canvas | Bars | Sidebars | Cards | Primary | Type |
| --- | --- | --- | --- | --- | --- | --- |
| Standard | Slate with a faint top sheen | Slate with hairline edges | Darker slate with inner edge lines | Raised slate, radius 10, soft shadow | Accent gel | UI font, muted uppercase labels |
| Fruity | Light grey; graphite in dark | Unified-toolbar gradient; graphite gradient | Vibrancy grey; dark grey | White, radius 12, layered shadows; graphite in dark | Accent gel | UI font, sentence-case labels, solid accent selection |
| Amiga | Flat grey, no gradients | Raised light grey with white and black lines | Dithered grey | Raised grey with black outline, radius 0 | Workbench blue, black text | VGA pixel font, black dividers |
| Cyberpunk | Night blue with cyan grid and scanlines | Night glass with yellow notch and underline | Darkest night with cyan neon rail | Cut top-left corner traced in cyan, radius 0 | Solid yellow, black text, glow | Oxanium capitals in yellow, cyan Share Tech labels |
| Black Gloss | Piano black with lacquer reflection | Classic gloss split | Black with diagonal reflection | Lifted lacquer with top highlight, radius 12 | Glossy accent gel | Silver Inter headings and labels |
| Crazy | Cream paper | Darker paper with a double ink rule | Darker paper with an ink rule | White card with an ink edge and a hard shadow, radius 5 | Pink with an ink edge and a hard shadow | Slab serif headings, brown labels |
| Lollipop | Cotton-candy pink with polka dots | Pink with a candy-cane band | Lavender ticking | White candy tins with pink shadow, radius 18 | Glossy plum gel, white text | Plum Montserrat headings |
| Organic | Walnut grain under shade | Carved wood with brass inlay | Oxblood leather with brass stitch | Burl panel, brass border and corner studs, radius 18 | Brushed brass, espresso text | Georgia serif in light brass |
| Electronic Dreams | Pale blue squared paper | Plain strip with an uneven line of blue pencil | Page margin with a coral line | Lighter slip of paper with an ink outline, radius 9 | Blueprint blue with a cream inner line | Handwritten headings, blue-grey labels |
| Windows XP | Luna cream | Luna toolbar gradient | Light blue task pane | White panel with blue header band, radius 3 | Luna blue gel, white text | Blue Trebuchet headings, Tahoma labels |
| Green Slime | Moss with sparse soft gel bubbles | Glossy moss with a lime gel lip, fat drops hanging in, staggered by width | Swamp with a glossy gel rail on the right, teardrop beads sliding down | Blobby gel shape, squishy shade | Lime gel, dark text | Bold lime Trebuchet headings |
| Voxel World | Ivory plaster with sparse trowel marks | Limestone blocks | Pale plaster shelf | Ivory key with a brass edge, radius 8 to 10 px | Petrol enamel with a brass line | Bold petrol headings |
| Orbit | Hull graphite with a breath of copper light | Machined plate with a light top edge | Darkest plate with one bright seam | Raised hull plate | Ice blue, near-black text | Barlow Condensed titles, Geist text |
| Minimal | White; graphite in dark | Paper with hairline | Paper with hairline | Plain, hairline border, no shadow | Solid ink, paper text | Geist 600, muted tracked labels |

**Tests.**

- `go test ./ui -run DesktopAppMaterials -count=1` runs `TestDesktopAppMaterialsTokens` (every theme sets every token, colours and contrast), `TestDesktopAppMaterialsFiles` (selectors, declarations, URLs, line budget and `@font-face` names), `TestDesktopAppMaterialsBundle` (order in `desktop-shell.bundle.css`), `TestDesktopAppMaterialsChecker` (the checker reports known-bad sets) and `TestDesktopAppMaterialsAdoptedByApps` (the adoption guard).
- The app marker tests run with `go test ./ui -run DesktopTheme -count=1`, for example `TestDesktopEverydayAppsUseThemeBridge`.
- `TestDesktopAppMaterialsAdoptedByApps` is the adoption guard: it reads the `/css/*.css` paths of `commonAppStyles` and `DESKTOP_APP_ASSETS` in `ui/js/desktop/core/module-loader.js` and requires each to reference `--vd-mat-`, except the entries of `desktopAppMaterialsExempt`, each with a one-line reason. An exempt entry that reads the tokens, or that no app loads any more, fails too.
- Visual review uses the survey harness in `reports/desktop-app-materials-2026-10-31/`. The folder is git-ignored (`/reports`) and holds `run-survey.ps1`, its README, `overlay.json` and the overlay test `zz_app_survey_test.go` (`TestZZAppSurvey`), which `overlay.json` maps into package `ui` for the run. The harness opens each app maximised in each theme (Fruity and Minimal in light and dark) and writes contact sheets. Run it from a shell that may start Chrome:

  ```powershell
  .\reports\desktop-app-materials-2026-10-31\run-survey.ps1 -Themes organic,cyberpunk -Apps synth-studio,files
  .\reports\desktop-app-materials-2026-10-31\run-survey.ps1 -Out D:\shots\round1 -SheetsOnly
  ```

  By default the output goes to `reports/desktop-app-materials-2026-10-31/out/`:

  - `sheet__<app>.png`: one app in every theme, in registry order.
  - `theme__<theme-label>.png`: every app in one theme. The labels are `fruity-light`, `fruity-dark`, `minimal-light` and `minimal-dark` for the two schemes.
  - `<app>/<theme-label>.png`: one 1280 × 800 screenshot per pair. `index.txt` gives the cell order of the sheets.

### Rules and Budgets

- Every selector in a skin starts with `.desktop-body[data-theme="<id>"]`. The first rule is that bare root rule.
- Every `animation` sits behind `:not([data-animations="false"])`. Reduced motion is enforced globally by the override in `desktop-shell-overrides.css`, so skins need no reduced-motion query of their own.
- Keyframes are named `vd-theme-<id>-*` and animate only `transform`, `opacity`, `offset` and `animation-timing-function`.
- `animateThen` removes a state class (`vd-window-opening`, `-closing`, `-minimizing`, `-restoring`, `vd-context-menu-opening` and `-closing`, `vd-window-menu-popover-closing`, `vd-start-menu-opening` and `-closing`) on the first `animationend` or `transitionend` whose target is that element. Events of the element's own `::before` and `::after` count as the element. While a state class is active, the element must not run a shorter pseudo-element animation or a transition of its own; animations on child elements are safe. An animation on a state class ends about 20 ms before the theme's `motion` timer, so the event removes the class before the fallback timer does.
- A skin that replaces the toast entrance animation scopes it to `.vd-toast:not(.vd-toast-closing)`, so the base exit animation still plays.
- `@font-face` families start with `Desktop Theme `.
- A skin file has at most 1150 lines. Crazy has at most 6 `infinite` animations (it has 1).
- A thumbnail has at most 8192 bytes and no `<script>`, `<foreignObject>`, `on*=` handler, `javascript:` or `http(s)://` URL, apart from the XML namespace declarations.
- For `!important`, `clip-path` and `will-change` conventions, see `ui/AGENTS.md`.

### Interaction details

Standard and Fruity add only hover, press and motion states, in the block at the end of `desktop-polish.css`; their resting pixels are unchanged.

- **Standard:** start-menu rows get an accent bar, unread bars pulse twice when the notification centre opens, and window buttons and the tray react on hover.
- **Fruity:** a spring curve on the dock magnification, the running dot hops in, menu-bar pills, and launchpad tiles lift.
- **Amiga:** requester dialogs with a blue title strip, grey bevelled toasts, Workbench menu separators and » submenu arrows, a block caret, and power and drive LEDs on the taskbar (the drive LED flickers in `step-end` steps).
- **Cyberpunk:** HUD corner brackets on panels, a scan line across the titlebar of the window that becomes active, a yellow marker bar on hovered menu rows, a toast status rail with a glitch entrance, a blinking block cursor on the active task button, and bracket corners on hovered desktop icons.
- **Black Gloss:** one specular sweep across the titlebar of the window that becomes active, an accent line and a slowly breathing dot on the active task button, a glass pill with an accent hairline on hovered menu rows, and a floor glow under hovered icons.
- **Crazy:** a pointing hand on toasts, a yellow slip under the pointed menu row and a torn pink one under the selected row, buttons that go down on their hard shadow, start symbols that jump, and icon labels on tilted paper slips.
- **Lollipop:** dock icons hop with squash and stretch, jelly buttons squish on press, toasts pop in like bubbles, sprinkles on toasts and the notification header, and candy-stripe rails.
- **Organic:** a brass sweep on the task button that becomes active, a brass inlay line on hovered menu rows, a brass strip on toasts, and one firefly over the taskbar.
- **Electronic Dreams:** brass pins on windows, crayon discs as window buttons, a highlighter stroke under the pointed menu row and a stroke of blue ink under the selected one, a pencil line under running apps that turns red for the active one, toasts held by a strip of tape, and icon labels written on the sheet.
- **Windows XP:** balloon toasts, a Luna caption strip on dialogs, the notification centre and the clock popup, menus that fade in, a Start menu that slides up, and short fades and scales for windows.
- **Green Slime:** icon labels on gel pills, panels as gel slabs with a glossy top lip and a lime bottom rim, squishy hover and press states, and a jelly settle on menus, the start menu and toasts.
- **Voxel World:** plaster panels in a thin rendered moulding for menus, popovers, dialogs and toasts, ivory taskbar buttons that turn to petrol enamel for the active window, and icon labels on dark rounded plates.
- **Orbit:** a short strip of warm window light on the focused window and the active task button, the planet of the scene as start button, and a strip of window light on the edge of a toast (red for an error). Nothing in the skin loops.
- **Minimal:** the hairline under the active task button draws in, press feedback of 1 px, an underline on hovered icon labels, and monochrome bells on the notification cards, with no ring for read entries.

Green Slime's `menuOpen` and `startOpen` timers are 240 ms and 280 ms, because their menu animations need that time.

### Secondary surfaces

Round 5 themed the secondary shell surfaces, which until then only took the theme's colour tokens: the Alt+Tab window overview (`.vd-window-overview*`, which replaced the `.vd-window-switcher` classes in round 6), the snap preview, the desktop selection marquee and selected icons, Spotlight, the keyboard shortcuts overlay (F1), desktop widgets with the widget drawer and widget manager, the shell file dialog's rows and sidebar, shell scrollbars and `::selection`. Standard and Fruity have no skin file; their rules are in the block "Polish round 5" at the end of `desktop-polish.css`. Round 5 did not restyle the spaces overview; it keeps the look it had before (token-based in most themes).

**Rules.**

- The snap preview `.vd-snap-overlay` has z-index 99 and is painted above the dragged window, because windows count their z-index up from 1. A skin keeps its fill light (about 0.14 to 0.18 effective opacity) and puts its character into the border, the inner highlight and the glow.
- Most of these surfaces have no state class: they are inserted or un-hidden. A plain `animation` on the element plays once when it appears. The window switcher re-renders on every Tab press, so an entrance animation on its items replays each time; most skins therefore animate only the active item or nothing.
- Seven classes in the base CSS are legacy and are rendered by no shell code: `.vd-widget-head`, `.vd-widget-title`, `.vd-widget-kind`, `.vd-shortcuts-row`, `.vd-shortcuts-keys`, `.vd-shortcuts-body` and `.vd-shortcuts-modal`. Do not style them. The F1 overlay is `.vd-shortcuts-panel` with `.vd-shortcuts-heading`, `ul.vd-shortcuts-list > li` holding `.vd-shortcuts-action` and `.vd-shortcuts-combo` (its `kbd` keys and `.vd-shortcuts-sep` separators, which stay on one line), and `.vd-shortcuts-close`. Built-in widgets have no head or title element.
- `.vd-spotlight-label` is a `<label>`; the base rule sets `display: block` so that its top padding applies.
- Chrome ignores `::-webkit-scrollbar` rules on an element that sets `scrollbar-color`. `.vd-scroll` sets it, so skins colour those scrollbars with `scrollbar-color`.
- Sticky notes keep their paper look in most themes; only Voxel World and Minimal restyle them.
- The closed widget drawer is parked at the right screen edge with `translateX(100%)`. A rule at the end of `desktop-polish.css` removes its `box-shadow` while it is closed in every skinned theme, so a skin's drawer shadow or glow cannot show as a strip along the screen edge. Standard and Fruity keep the base shadow.
- A window card in the spaces overview is a `div` with `role="button"`, not a `<button>`. The card embeds a scaled copy of the window's own HTML, which contains buttons, and a button inside a button makes the HTML parser break the card apart. The copied content is marked `inert` and `aria-hidden`.
- **Notification cards.** Each card is a grid of icon, title and time. The lead icon is the sending app's own icon. An entry without a live app, such as the desktop's own, shows the tray bell, or a warning sign when it is an error. An unread card has a slim bar at its left edge in `--vd-notification-tone`. `data-level="error"` colours the frame, title, bar and icon in the error tone. The header shows a count of unread entries, and the list fades at its scrolled edges (`css/desktop-chrome.css`).
- **Panel titles.** The modal, notification centre, shortcuts overlay, Spotlight label, file dialog and spaces overview titles share one zero-specificity rule in `css/desktop-chrome.css`, fed by `--vd-mat-heading-*`. A skin changes them through those tokens.

**Per theme.**

- **Standard:** the switcher has larger icons, an accent ring and a lift on the active item, with a drop-in. Selected desktop icons get an accent plate. The marquee and the snap preview have an accent hairline. Spotlight has an accent focus ring, an accent bar on the active row and a drop-in. The F1 overlay uses real key caps. The selected file-dialog row and sidebar item get an accent bar. Scrollbars are thin and take the accent on hover.
- **Fruity:** the switcher has frosted cards with a 22 px radius and a spring pop. The snap sheet has a 20 px radius. Spotlight has a larger radius and larger type. Widgets and the drawer have large radii.
- **Amiga:** switcher entries are bevelled gadgets, and the active one is sunken in the selection blue. The snap preview is a bare 2 px outline without fill, like a Workbench window drag. Spotlight and the F1 overlay are requesters with a blue title strip, a recessed string gadget and raised key gadgets. Widgets get a blue title strip and a bevel. Shell panels use prop-gadget scrollbars. A submenu's parent entry stays inverse while the submenu is open. There is no motion.
- **Windows XP:** the switcher is the classic task switcher, with beige cells, a blue frame on the active one and the title in a sunken field. The marquee is a selection-blue rubber band, and the snap preview is a framed lighter sheet. Spotlight and the F1 overlay are system dialogs with a Luna caption strip, solid blue selection rows and beige 3D key caps. Widgets are Luna-framed. The taskbar thumbnail tooltip is pale yellow. The file dialog has a common-dialog look, with a blue places bar and blue selection rows. All shell panels have Luna scrollbars.
- **Cyberpunk:** switcher entries are HUD chips with corner ticks and a yellow marker bar on the active one. The snap preview is a docking frame with yellow brackets and a scan hairline; this is the theme's one new infinite animation, and it runs only while the preview is shown. The marquee is a targeting box. Spotlight has a `>` prompt. Key caps are yellow on black. Widgets are HUD panels. The drawer and the file dialog use marker bars. Scrollbars are square and cyan. `::selection` is yellow.
- **Electronic Dreams:** overviews, Spotlight, the widget drawer and widgets are cream notes on the blueprint. The snap preview and the marquee are dashed pencil, and selected icons get a ring in white pencil. Key caps are paper labels. Scrollbar thumbs are a pencil line in a dotted groove.
- **Black Gloss:** switcher tiles are glass, with an accent hairline and a floor glow under the active one. The snap preview is a glass slab with an accent hairline. Selected icons sit on a glass plate. Spotlight is a glass bar with one specular sweep when it appears. Key caps are glossy. Widgets, the drawer and the widget manager are glass slabs. This is the skin's first scrollbar and `::selection` styling.
- **Orbit:** the snap preview and the marquee are plain ice-blue frames. Panels, menus, Spotlight, switcher and widgets are the same graphite hull plate, titles use Barlow Condensed.
- **Crazy:** overviews, Spotlight, the widget drawer and widgets are cards with a cut edge and a black rule. Key caps are typewriter keys. Scrollbar thumbs are a black slug in a ruled gutter. `::selection` is white on pink.
- **Lollipop:** switcher entries are candy capsules, and the active one is glossy and hops. The snap frame is dotted pink, and the marquee is dotted in pastel colours. Spotlight and the F1 overlay are candy panels with sprinkles. Spotlight has a pill input, and key caps are jelly. Widgets are marshmallow cards. Scrollbars are candy pills. `::selection` is pink.
- **Organic:** switcher entries are wooden tiles in brass frames. The active one has a brass inlay and an amber glow. The snap preview is an amber sheet in a brass inlay frame. The marquee is a brass hairline. Spotlight has a brass search plate, and its rows have a brass inlay line. Key caps are round and brass. The drawer is a wooden side board. Scrollbar thumbs are brass.
- **Green Slime:** the gel slab material now also covers the switcher tiles, Spotlight, the F1 panel, widgets, the drawer and the widget manager. The active switcher tile gets a lime rim and a jelly pop. The snap preview is a gel sheet with a thick lime rim. The marquee is a lime film. The gel pill behind the icon labels now extends to the whole icon on hover, focus and selection. Key caps and scrollbars are gel. There are no drips.
- **Voxel World:** the snap preview is a light plaster field with a brass outline, the marquee is petrol with the same outline, and selected icons sit on a petrol plate with a brass edge. Widgets are plaster panels in a stone and brass edge, and sticky notes have an inked paper edge. Key caps are ivory with a brass edge.
- **Minimal:** hairline treatment throughout. Spotlight has a small-caps label, an underlined input and a 2 px ink marker on the active row. Key caps are hairline. Widgets, the drawer and the switcher use hairline cards. The active file-dialog sidebar item has an ink marker. Sticky notes are quiet paper in the panel colour, with a hairline instead of yellow. Selected icon labels have an underline.

### Shell contracts for skins (round 6)

These rules live in the base shell files, so every skin gets them. A skin changes the look of a surface through its own rules; it must not change placement, clipping or the focus logic described here.

- **Tray popovers.** `placeTrayPopover` (`core/shell-chrome-runtime.js`) places the clock popup, the notification centre and the quick settings panel 8 px below or above the edge of the bar that holds their anchor (`.vd-taskbar` or `.vd-global-bar`), not from the button. Horizontal placement follows the anchor. Do not offset these panels in a skin. `data-placement` (`above` or `below`) records the side.
- The paint of these panels is clipped on the bar side (`clip-path` on `[data-placement]`, `desktop-polish.css`), so a panel shadow never darkens the bar. A skin may still draw shadows on the other sides.
- **Keyboard focus.** `--vd-accessibility-focus` is the shell ring colour: amber in dark schemes and a deep blue under `.desktop-body:where([data-scheme="light"])` (`desktop-accessibility.css`). A skin sets it in its root rule to change the ring. Black Gloss, Crazy, Lollipop, Minimal and Voxel World do.
- Shell text inputs show one ring. The field border takes the ring colour and the field's own glow is dropped.
- The page stylesheet's teal focus halo (`--accent` and `--accent-dim` in `shared-components.css`) is blanked on shell surfaces. A shell control with no focus rule of its own gets the shell ring. App content inside windows keeps the page styles.
- **Taskbar task buttons.** The window row is a grid. Each track stops at the button's natural width, up to the per-button cap (`max-width: 186px`, `desktop-taskbar.css`), and the tracks share the rest of the bar. Short labels stay whole and long ones are ellipsised. Labels are dropped (icon only; the title still names the app) only when the bar is too narrow for the number of buttons (container queries for 4 to 12 buttons, `desktop-taskbar.css`). A skin limits button width with `min-width`, `max-width` or grid columns. Windows XP sets `min-width` and `max-width` (`desktop-theme-windows-xp.css`); the `flex` declaration in the same rule has no effect on a grid item.
- Below 900 px the agent button is icon only. Its label is clipped, not removed, so the button keeps its name.
- **Tray buttons.** Fullscreen, bell, quick settings, pager, the potted-plant button (`.vd-leafy-shell`, 24 px in a dock or menu bar) and the other tray controls share one hover and press rule (`desktop-polish.css`). A new tray button joins that rule and the tray list of each skin that has one. While a popover is open, its button carries `aria-expanded="true"`, and the bell, quick settings and clock take an open state from the accent tokens.
- **Clock.** In a taskbar the clock is a tray button with a 28 px plate and a low-specificity radius, so a skin's own shape wins, and it keeps that shape while open. It has no shared hover and press rule.
- **Error toasts.** `.vd-toast[data-type="error"]` has a danger title (`--ds-color-danger-fg`) in the base. The base also draws a 3 px danger inset edge, but only for Standard, Fruity, Black Gloss, Green Slime and Minimal (the selector list at `desktop-polish.css`, line 258). Amiga, Cyberpunk, Crazy, Lollipop, Windows XP, Voxel World, Orbit, Organic and Electronic Dreams draw their own error edge or blink and are not in that list. Green Slime is in the list, but its own error rule (`desktop-theme-green-slime.css`) wins on specificity.
- **Global menu bar (dock shells).** Below 1024 px the app name is hidden and the menu buttons tighten before any name is ellipsised (`desktop-chrome.css`). A window menubar inside a titlebar narrower than 440 px tightens its gap and padding instead of overflowing (`desktop-windows.css`, container query).
- **Removed classes.** `.vd-window-switcher` and `.vd-switcher-item`, `.vd-switcher-icon` and `.vd-switcher-label` no longer exist. The Alt+Tab switcher is the window overview, styled by `.vd-window-overview*`.

### Effects API

- The host `ui/js/desktop/theme-fx/fx-core.js` exposes `window.AuraDesktopThemeFx` with `register(id, impl)`, `start(id, options)`, `stop()`, `activeId()`, `inspect()` and `command(name, payload)`.
- `inspect()` returns the active effect's diagnostics with `activeId`, `motion`, `paused` and `aborted` added. With no active effect it returns `activeId: ''`.
- `command(name, payload)` forwards to the active effect's `command(name, payload)` and returns its result. It returns `null` when no effect is active, when the effect has no `command` method, when the call throws, or when the result is `undefined`. Tests and debugging use it to trigger effect actions, for example Green Slime's `bubble`, `poke`, `drop` and `quality` commands and Orbit's `orbit.time`, `orbit.quality`, `orbit.capture`, `orbit.ping` and `orbit.burst` commands.
- An effect module `ui/js/desktop/theme-fx/<id>.js` registers `{ start }` under its theme id. `start({ layer, signal, options })` returns `{ pause, resume, stop }` and may add `inspect` and `command`; missing methods are no-ops.
- The host creates `.vd-theme-fx-layer` (fixed, full viewport, `pointer-events: none`, one z-index step below `--vd-z-dock`; the rule lives in `desktop-base.css`), an AbortController and a `visibilitychange` listener. A hidden tab calls `pause()` and a visible tab calls `resume()`.
- `stop()` runs before the signal is aborted and the layer is removed. Bind listeners to `signal` and release everything in `stop()`.
- `options.motion` separates material rendering from movement. Crazy, Electronic Dreams, Giger, Green Slime, Voxel World and Orbit declare `staticFx: true`: reduced motion and disabled animations keep a still frame with no continuous animation loop. Mobile desktop mode uses the CSS skins and local wallpaper without loading a material renderer.
- `window.AuraDesktopWindowEffects.snapshot()` exposes visible window geometry. The `aurago:desktop-window` event reports open, focus, drag/resize start/update/end, minimize, restore, maximize, snap and accepted close, with window ID, rectangle, z order, workspace, velocity and restoration-silence information. An `open` precedes focus; a rejected close never emits destruction. Effects must not mutate application state or intercept input.
- The night sketchbook renders in `night-sketchbook-scene.js`, the pencil work around the windows in `night-sketchbook-marks.js`; `electronic_dreams.js` owns window events, pointer, notices, sounds and lifecycle.
- The voxel harbour renders in `voxel-harbour-scene.js`, the flying and falling cubes in `voxel-harbour-blocks.js`; `voxel_world.js` owns window events, pointer, sounds and lifecycle. The theme needs no library: both canvases are plain WebGL2, and the frames of the windows are CSS border images.
- The cubes use ballistic motion with at most 420 instances on one canvas whose loop ends with the last cube. Long frame intervals lower the render resolution of the harbour. Hidden tabs suspend work; switching themes releases observers, textures and WebGL contexts. Hardware frame-rate acceptance is separate from the software-WebGL browser fixture.
- The paper theatre renders in `paper-theatre-scene.js`; `paper-theatre-acts.js` moves the pictures around the windows, one Web Animation per picture and no loop of its own; `crazy.js` owns window events, pointer, notices, sounds and lifecycle.
- The dock renders in `giger-dock-scene.js`, plain WebGL2 without a library; `giger-dock-acts.js` closes the capsule around windows, one Web Animation per part and no loop of its own; `giger.js` owns window events, pointer, sounds and lifecycle.

### Crazy

Crazy is a paper theatre: old engravings, cut out by hand and pushed onto a stage of loud halftone paper. It is strictly flat. Its effect is registered as `crazy` and declares `staticFx: true`, so reduced motion keeps a still picture (see *Effects API*).

**Stage.** With the theme wallpaper, the stage renders on its own canvas in `.vd-fx-crazy-scene`, fixed at z-index -1 like the live wallpapers. The figures are cut-outs from one sprite sheet and cast a hard paper shadow:

- a professor whose hat is the lid of his head: fish, a flag, a smaller professor or a teapot come out of it, and unread notices keep it open;
- a cow on a unicycle that rides the rope between a tower and a giraffe;
- an octopus at the grand piano; without a connection it stops and wonders;
- a sun that turns into a moon at night, winged eyes that avoid the pointer, and a large foot in the clouds;
- things on legs that cross the floor to the beat: at least three, one for every open window, at most seven.

Every eye follows the pointer, also the one in the start button. Every 27 seconds one of seven incidents happens (a flying teacup borrows the cow, a pig flies a loop, it rains sardines). After 95 seconds the backdrop is torn off and the next of four hangs there.

**Visitors.** A press on a figure sets it off; a press on the sun also changes the backdrop. The bare paper answers with a bang. Presses count at most once per 160 ms. A touch counts on release, and only for a tap (within 500 ms, less than 8 px, not cancelled).

**Light of the day.** `nightAt(hour)` in `paper-theatre-scene.js` blends the four printing colours over the local clock from pink, yellow and turquoise to violet, orange and blue. The engravings keep their brightness.

**Shell.** Windows hang in a stone picture frame with a cherub or an eye on top, menus and notes are cards with a cut edge, the start menu hangs under a theatre curtain, and the taskbar is a mouth: red lips, gold teeth and running apps as white teeth. The parts are images in `ui/img/themes/paper-theatre/ui/`. Titles use the slab serif of the device (Rockwell with Office, Superclarendon on a Mac) and the bundled Special Elite elsewhere; typewritten labels always use Special Elite. The skin sets `--vd-icon-overhang: 16px`, so the last row of desktop icons ends above the upper lip; the desktop measures the height of the bar itself.

**What happens to windows.** `paper-theatre-acts.js` moves plain pictures in the effect layer with Web Animations on `transform` and `opacity`:

- a closed window is stamped flat by the foot, bitten away by golden dentures or carried off by a hand, in turn (dentures only below 1000 px width);
- a minimised window is pulled in by the tongue of the taskbar and spat out again when it returns;
- two fingers let a new window down, and a dragged window runs on chicken legs;
- a maximised or snapped window lands with a bang.

The act writes its name to `data-crazy-exit` on the window (`stomp`, `bite` or `snatch`), and the skin carries the window itself. Acts take no clicks, use at most 46 pictures at once and leave the layer empty.

**Wallpaper and fallback.** `/img/wallpapers/themes/crazy.webp` and the upright `crazy-portrait.webp` are frames of the stage. They show while the sprite sheet loads, on phones, on software WebGL (SwiftShader, llvmpipe and similar) and without WebGL2. With any other wallpaper the theme keeps the shell and the window acts and builds no stage. *Fractal Trip* stays available as a wallpaper.

**Performance.**

| Level | Resolution | Frame rate |
| --- | --- | --- |
| 0 | 100 % | 60 fps |
| 1 | 80 % | 60 fps |
| 2 | 62 % | 40 fps |

- The level falls only when frames take clearly longer than the natural interval of the display, measured before the first picture; a remote screen with 30 fps keeps the full resolution. The longer side of the canvas never exceeds 2880 px.
- A frame draws one printed backdrop and one list of cut-outs. While a window covers more than 98.5 % of the desktop, the stage draws one frame per second. It pauses while the page is hidden.
- With reduced motion or disabled animations, the stage shows one still picture, refreshed every minute, and no window act runs.

**Commands.** Tests and screenshots drive the stage through `AuraDesktopThemeFx.command(name, payload)`:

- `crazy.time` `{hour: 0..24 | null}` sets or clears a fixed hour.
- `crazy.freeze` `{t: seconds | null}` freezes the clock of all figures.
- `crazy.opening` `{k: 0..1}` sets how far the figures have entered.
- `crazy.backdrop` `{n: 0..3}` hangs a backdrop.
- `crazy.gag` `{name}` plays an incident: `ufo`, `pig`, `balloon`, `duster`, `poke`, `sardines` or `fishmonger`.
- `crazy.quality` `{level: 0..2 | null}` locks the quality level.
- `crazy.press` `{x, y}` presses a point in CSS pixels and returns the figure.
- `crazy.exit` `{kind}` chooses how the next window ends.

`AuraDesktopThemeFx.inspect()` returns `renderer` (`webgl2`, `poster` or `none`), `software`, `ready`, `acts` (`live`, `legs`, `played`, `loaded`), `rafPending`, `windowCount`, `coverage`, `error` and the `scene` with `frames`, `hour`, `night`, `backdrop`, `gag`, `walkers`, `quality`, `costMs`, `quads` and the touch areas in `boxes`. Set `window.__auraCrazySoftwareGL = true` before the theme starts to draw the stage on software WebGL anyway.

**Files.** In `ui/js/desktop/theme-fx/`:

- `paper-theatre-plan.js`: places and shared curves, DOM-free
- `paper-theatre-shaders.js`, `paper-theatre-brush.js`: GLSL and the list of cut-outs
- `paper-theatre-cast.js`, `paper-theatre-band.js`, `paper-theatre-gags.js`: figures, floor and incidents as functions of the clock
- `paper-theatre-scene.js`: light of the day, pictures, quality and the frame
- `paper-theatre-acts.js`: what happens to windows
- `crazy.js`: orchestrator, registered with fx-core

The pictures are in `ui/img/themes/paper-theatre/`, their sources in `assets/paper-theatre/`; the symbols are described in `documentation/desktop-icon-themes.md`. `assets/paper-theatre/AGENTS.md` owns the workflow for both.

**Tests.**

- `node scripts/test-ui-regressions.mjs` covers the stage for ten screen shapes, every figure and incident and the light of the day. It needs no browser.
- The browser tests in `ui/desktop_theme_paper_theatre_browser_test.go` need `AURAGO_RUN_BROWSER_SMOKE=1`: a still with reduced motion, the living stage, and window acts that take no click and leave nothing behind.

### Electronic Dreams

Electronic Dreams is a night sketchbook: a hand-drawn dream machine on deep blue paper, strictly flat and without any 3D. One closed circuit runs around the edges of the sheet and leaves the middle quiet. Its effect is registered as `electronic_dreams` and declares `staticFx: true`, so reduced motion keeps a still picture (see *Effects API*).

**Drawing board.** With the theme wallpaper, the board renders on its own canvas in `.vd-fx-dreams-scene`, fixed at z-index -1 like the live wallpapers. The parts are drawings from one sprite sheet. Wires, resistors, coils, notes and measures are ink that the page draws itself, so they fit every window shape and the language of the interface. Everything that moves is drawn live:

- a sleeping gopher who cranks the moon up on a winch, with the real phase of the moon;
- a dream whale in the clouds who spouts now and then;
- the current as beads of light, a glowing valve, a telegraph key that taps its text in Morse code, bells and a dreamcatcher;
- a water tank with a paper boat, a shower and the light bulb flower that it waters, with a moth around it at night;
- a sheep counter: one sheep jumps the fence every nine seconds and moves the needle;
- a clock with the real time and a cat asleep on it, a calendar sheet with the real date, and a snail that needs the whole day for the bottom edge.

The measures on the sheet are its true size in millimetres at 96 dpi. When the theme starts, a pencil draws the circuit once around the sheet.

**Visitors.** A press on a part of the machine sets it off: the switch or the bulb cuts the current, the bells ring, the whale spouts, the sheep jumps, the cat wakes up. A press on the bare sheet leaves a doodle, at most once per 180 ms. A touch counts on release, and only for a tap: it must end within 500 ms, move less than 8 px and not be cancelled. New notices ring the bells, unread ones light the red lamp, and the current stops while the connection is lost.

**Light of the day.** `moodAt(hour)` in `night-sketchbook-scene.js` interpolates the paper over the local clock. It stays blue all day and is darkest at night, when the bulb lights up the sheet. The value `--vd-theme-dreams-night` on the body carries the night (0 by day, 1 at night), also with another wallpaper.

**Shell.** Windows are sheets of pale blue squared paper with a torn edge, two ruled lines and brass pins. Menus, dialogs and toasts are cream notes, the start menu is a sketch pad with a wire binding, and the taskbar is a wooden ruler in real centimetres. The paper parts are nine-slice images in `ui/img/themes/night-sketchbook/ui/`. Titles use the bundled font Shadows Into Light Two; Greek, Hindi, Japanese and Chinese fall back to the system font.

**Pencil work.** `night-sketchbook-marks.js` draws on `.vd-fx-dreams-canvas` in the effect layer:

- construction lines and compass arcs around an opening, maximised, snapped or restored window;
- an eraser that rubs out a closed window, with crumbs;
- a dashed flight line to the taskbar button when a window is minimised;
- width and height in pixels and plumb lines to the ruler while a window is moved or resized;
- the doodles of the bare sheet.

Nothing is painted over a window or the taskbar: their areas are cut out again at the end of each frame. The loop ends with the last mark, and at most 14 marks run at once.

**Wallpaper and fallback.** `/img/wallpapers/themes/electronic_dreams.webp` and the upright `electronic_dreams-portrait.webp` are frames of the board without its notes, because a picture cannot be translated. They show while the drawings load, on phones, on software WebGL (SwiftShader, llvmpipe and similar) and without WebGL2. The shell looks the same then. With any other wallpaper, the theme keeps the shell and the pencil work and builds no board.

**Performance.**

| Level | Resolution | Frame rate |
| --- | --- | --- |
| 0 | 100 % | 30 fps |
| 1 | 80 % | 30 fps |
| 2 | 62 % | 24 fps |

- The level follows the achieved frame cadence: slow frames step down, a long run of fast frames steps back up. The longer side of the canvas never exceeds 2880 px.
- The ink is painted once per size, language and icon column. A frame draws the paper and one vertex list.
- While a window covers more than 98.5 % of the desktop, the board draws one frame per second. It pauses while the page is hidden.
- With reduced motion or disabled animations, the board shows one still picture, refreshed every minute, and no pencil work runs.

**Commands.** Tests and screenshots drive the board through `AuraDesktopThemeFx.command(name, payload)`:

- `dreams.time` `{hour: 0..24 | null}` sets or clears a fixed hour.
- `dreams.freeze` `{t: seconds | null}` freezes the clock of everything that moves.
- `dreams.opening` `{k: 0..1}` sets how much of the sheet is drawn.
- `dreams.quality` `{level: 0..2 | null}` locks the quality level.
- `dreams.press` `{x, y}` presses a point of the sheet in CSS pixels.

`AuraDesktopThemeFx.inspect()` returns `renderer` (`webgl2`, `poster` or `none`), `software`, `ready`, `rendererReady`, `frameCount`, `marks`, `measuring`, `marksDrawn`, `rafPending`, `windowCount`, `coverage` and `error`. Its `scene` reports `ready`, `lost`, `frames`, `hour`, `night`, `reveal`, `unread`, `online`, `quality`, `frozen`, `canvas`, `costMs`, `vertices`, `unit`, `left`, `running` and the `machine` with its current and its touch areas. Set `window.__auraDreamsSoftwareGL = true` before the theme starts to draw the board on software WebGL anyway.

**Files.** In `ui/js/desktop/theme-fx/`:

- `night-sketchbook-layout.js`: plan of the sheet, DOM-free
- `night-sketchbook-ink.js`: wires, symbols, notes and measures on a 2D canvas
- `night-sketchbook-shaders.js`, `night-sketchbook-brush.js`: GLSL and the vertex list
- `night-sketchbook-creatures.js`, `night-sketchbook-machine.js`: figures and parts as functions of the clock
- `night-sketchbook-scene.js`: light of the day, pictures, quality and the frame
- `night-sketchbook-marks.js`: pencil work around the windows
- `electronic_dreams.js`: orchestrator, registered with fx-core

The words on the sheet are `desktop.dreams_note_*` in all sixteen languages. The drawings are in `ui/img/themes/night-sketchbook/`, their sources in `assets/night-sketchbook/`; the symbols are described in `documentation/desktop-icon-themes.md`. `assets/night-sketchbook/AGENTS.md` owns the workflow for both.

**Tests.**

- `node scripts/test-ui-regressions.mjs` covers the plan for eleven window shapes, the machine and the light of the day. It needs no browser.
- The browser tests in `ui/desktop_theme_night_sketchbook_browser_test.go` need `AURAGO_RUN_BROWSER_SMOKE=1`: a still with reduced motion, the living board, and pencil work that never covers a window.

### Giger

Giger is a flooded dock inside something that once lived: ribs, vertebrae and hoses, and in the middle a white glider without a single seam. Two design worlds meet there, the biomechanical hall and the flowing, aerodynamic hull. Its effect is registered as `giger` and declares `staticFx: true`, so reduced motion keeps a still picture (see *Effects API*).

**Scene.** With the theme wallpaper, the dock renders on its own canvas in `.vd-fx-giger-scene`, fixed at z-index -1 like the live wallpapers:

- The hall is rendered in Blender, one picture per group of lights, with depth, normals and the mirror image in the water. The browser mixes the lights, so the hour changes the light and not only a tint.
- The glider is a real mesh. It rocks on its four hoses, leans towards the pointer, and its lacquer mirrors the lit hall. The hoses are curves that follow the glider late; pulses of amber light run through them to the gills.
- Shafts of light cross the air with the shadow of the glider in them, dust drifts, drops fall from the vault and leave rings on the water.
- A warm lamp follows the pointer and goes out after six seconds without a movement.

**Visitors.** A press on the bare desktop reaches the dock: the glider dips and its gills flare, the water answers with rings, the walls light up their veins. Presses count at most once per 320 ms. A touch counts on release, and only for a tap (within 500 ms, less than 8 px, not cancelled).

**Light of the day.** `moodAt(hour)` in `giger-dock-scene.js` blends the lights over the local clock: cool night with amber lamps, sun through the left windows in the morning, through the right ones in the afternoon, deep orange towards the evening.

**Shell.** Windows sit in a pearl hull with openings at the corners, a dark spine and a glowing vein at the foot of the active window. Title and window buttons lie in two hulls of their own that fold up on narrow windows. The taskbar is a spine whose thorns stand behind the windows, the start button is the glider, running apps are pods. The parts are images in `ui/img/themes/giger-dock/ui/`. The skin has no `backdrop-filter`.

**What happens to windows.** `giger-dock-acts.js` closes two halves of a pearl hull around a window, as plain pictures in the effect layer with Web Animations on `transform` and `opacity`:

- a closed window flies off into the hall in its capsule;
- a minimised window flies to its pod in the taskbar and returns from there;
- an opening window arrives in the capsule.

The act sets `data-giger-hull` on the window (`shut` or `part`), and the skin times the window itself to the capsule. At most four capsules are in the air; further windows simply fade, as on phones. Acts take no clicks and leave the layer empty.

**Wallpaper and fallback.** `/img/wallpapers/themes/giger.webp` and the upright `giger-portrait.webp` are frames of the scene at 16:00. They show while the scene loads, on phones, on software WebGL (SwiftShader, llvmpipe and similar) and without WebGL2. With any other wallpaper the theme keeps the shell and the window acts and builds no scene.

**Performance.**

| Level | Resolution | Steps through the air | At rest | While the pointer plays |
| --- | --- | --- | --- | --- |
| 0 | 100 % | 22 | 30 fps | 60 fps |
| 1 | 80 % | 16 | 30 fps | 45 fps |
| 2 | 62 % | 11 | 24 fps | 30 fps |

- The level falls only when frames take clearly longer than the natural interval of the display, measured before the first step. The longer side of the canvas never exceeds 2880 px, the device pixel ratio counts up to 2.
- While a window is dragged or resized, the scene draws at most 30 fps. While a window covers more than 98.5 % of the desktop, it draws one frame per second. It pauses while the page is hidden.
- Nothing outside the canvas is written while the pointer moves or a window is dragged.
- With reduced motion or disabled animations, the scene shows one still picture, refreshed every minute, and no window act runs.

**Commands.** Tests and screenshots drive the scene through `AuraDesktopThemeFx.command(name, payload)`:

- `giger.time` `{hour: 0..24 | null}` sets or clears a fixed hour.
- `giger.freeze` `{t: seconds | null}` freezes the clock and rests every spring, so the frame is reproducible.
- `giger.quality` `{level: 0..2 | null}` locks the quality level.
- `giger.poke` `{x, y}` presses a point in CSS pixels and returns `craft`, `floor` or `wall`.
- `giger.capture` `{type, quality}` returns the frame as a data URL.
- `giger.finish` waits for the graphics card, for measurements.

`AuraDesktopThemeFx.inspect()` returns `renderer` (`webgl2`, `poster` or `none`), `software`, `ready`, `wallpaper`, `acts` (`live`, `loaded`, `played`), `rafPending`, `windowCount`, `coverage`, `pokes`, `error` and the `scene` with `frames`, `view` (`wide` or `tall`), `hour`, `amber`, `quality`, `pace`, `costMs`, `canvas`, `tilt`, `lamp`, `flare` and `running`. Set `window.__auraGigerSoftwareGL = true` before the theme starts to draw the scene on software WebGL anyway.

**Files.** In `ui/js/desktop/theme-fx/`:

- `giger-dock-shaders.js`: GLSL
- `giger-dock-scene.js`: light of the day, glider, hoses, water, quality and the frame
- `giger-dock-acts.js`: what happens to windows
- `giger.js`: orchestrator, registered with fx-core

Pictures and mesh are in `ui/img/themes/giger-dock/`, their sources in `assets/giger-dock/`; the symbols are described in `documentation/desktop-icon-themes.md`. `assets/giger-dock/AGENTS.md` owns the workflow for both.

**Tests.**

- `node scripts/test-ui-regressions.mjs` covers the light of the day, the hoses and the size of the mesh. It needs no browser.
- The browser tests in `ui/desktop_theme_giger_dock_browser_test.go` need `AURAGO_RUN_BROWSER_SMOKE=1`: a still with reduced motion, the living dock, and window acts that take no click and leave nothing behind.

### Green Slime

The Green Slime effect (`ui/js/desktop/theme-fx/green_slime*.js`) draws a translucent lime gel around each window frame, with drips, bubbles, strands and free drops. The simulation is DOM-free. The bridge in `green_slime.js` passes it window geometry, overlay masks and pointer input, and draws the finished scene with one renderer. The gel never paints over window content, higher windows or overlays. The layer has `pointer-events: none`, and the pointer listeners are passive, so the desktop keeps every event.

**Files and bundle order.** The `desktop-theme-fx` bundle loads these parts in this order, after `fx-core.js` and the parts of Crazy and Electronic Dreams:

1. `green_slime_geometry.js` (`AuraGreenSlimeGeometry`): constants, seeded RNG, rounded-rectangle perimeter and gel profile.
2. `green_slime_bubbles.js` (`AuraGreenSlimeBubbles`): bubble lifecycle.
3. `green_slime_touch.js` (`AuraGreenSlimeTouch`): hover, wake, poke and strand.
4. `green_slime_sim.js` (`AuraGreenSlimeSim`): surfaces, ripple wave, drops, splats, the scene, the bounded event queue (`takeEvents()`) and `soundCue()`.
5. `green_slime_canvas2d.js` (`AuraGreenSlimeCanvas2D`): Canvas 2D renderer.
6. `green_slime_gl_shaders.js` (`AuraGreenSlimeGLShaders`): GLSL sources.
7. `green_slime_gl.js` (`AuraGreenSlimeGL`): WebGL2 renderer.
8. `green_slime.js`: DOM bridge, renderer choice, `inspect()` and `command()`, registered as `green_slime`.

Each part is an IIFE that attaches one global. Keep the order: `green_slime_gl.js` reads the shader module when it loads, and the bubble and touch factories read the geometry global. The split keeps each file under 1,100 lines.

**Renderer.** `chooseRenderer()` tries WebGL2 first. Both renderers draw into a single `.vd-fx-slime-canvas` element inside the effect layer, and the fallback replaces that element instead of adding a second canvas. The Canvas 2D fallback takes over when:

- WebGL2 is unavailable, or the GPU is a software renderer (SwiftShader, llvmpipe, lavapipe, softpipe, or a "software" or "basic render" string). The test hook `window.__auraSlimeSoftwareGL === true` overrides the software check.
- The programs do not build or link, fewer than 120 fragment uniform vectors are available, or the build runs longer than 30 s.
- The WebGL context is lost. The GL canvas prevents the default, and the fallback stays for the rest of this effect instance.
- Frames stay slow. An average frame time above 22 ms over two consecutive 2 s windows lowers the render scale to 0.75. An average above 45 ms over two windows at that scale switches to the fallback.

A canvas that has handed out a WebGL context cannot give it up, so the fallback always gets a fresh canvas. A theme change starts the effect again, and WebGL2 is tried first again.

**Async build and fade-in.** The gel, drop and mask programs link as one job. With `KHR_parallel_shader_compile`, the driver builds them on its own threads and the effect polls their status every 8 ms; nothing is drawn until they finish. Once the build completes, the gel fades in over 400 ms with a cubic ease-out, so it oozes into view instead of popping. The fade multiplies the gel, its cast shadow, the drops and the splats, but not the stencil masks. It is recomputed for each rendered frame from the time since the build finished. Without the extension, the link blocks instead. `inspect()` reports `fade`, `compileMs`, `blockedMs` and `parallelCompile`.

**Backdrop.** `texture` mode refracts the real wallpaper. It needs the body to paint exactly one `url()` image with `background-size: cover`, `background-attachment: fixed`, `background-repeat: no-repeat` and a centred position, and no visible live wallpaper (`#vd-wallpaper-live`) or `.vd-wallpaper-fx` overlay. The image is decoded, downscaled so that its longer side is at most 2048 px and the GPU's texture limit, and uploaded with mipmaps. `inspect().backdrop` reads `loading` meanwhile. Every other case is `translucent`, with the reason in `inspect().backdropReason`. The gel then uses a fixed wallpaper-like tone in place of the refracted image, keeps at least 90% opacity within 8.5 px of the frame (falling to zero by 13 px), and turns see-through where it is thin. The Canvas 2D renderer is always translucent. In texture mode, pixels inside an under-rectangle (lower windows, desktop icons and widgets) are drawn translucent instead of refracted. The backdrop is checked again when the body, the live wallpaper or the overlay changes, and 350 ms, 1.2 s and 3.5 s after start.

**Material.** The gel is a height field over each frame: a dome that rises from the outline, a wetting dip at the frame, three slow flow waves and a fine relief, with normals from finite differences of the field (threads use their own round section). Each pixel refracts the backdrop, frosted with thickness, absorbs light per colour channel with depth, and adds a milky lime in-scatter glow and a dark refracted rim. Reflections come from a soft box and a sky, weighted by Fresnel. On top sit a sharp and a broad highlight, a thin white line on the lit flank, a lime caustic band on the side away from the light, a dark contact line with a meniscus glint at the frame, and a soft cast shadow with a lime fringe. Trapped air bubbles and sparse particles drift inside. Drops and splats use the same shading.

**Bubbles.** Each bubble passes through five stages. The stage lengths below are random within the ranges shown. Fast bubbles, from pokes and hard drag stops, use shorter stages with a 0.4–0.6 s grow.

| Stage | Length | What is drawn |
| --- | --- | --- |
| `nucleate` | 0.5–0.9 s | Gas pocket inside the gel: a lens with a clear centre and a dark rim |
| `grow` | 1.4–3.2 s | The dome rises and swells from the gel while the film thins |
| `hold` | 0.2–0.8 s | A quiver, with a faint thin-film tint at the apex |
| `burst` | 0.11–0.16 s | A hole opens above the apex, the rim retracts across the cap and 3–7 micro-droplets fly off |
| `crater` | 0.675–1.125 s | A depression with a damped ring and a small central rebound, then the gel heals |

Ambient bubbles follow a Poisson process with a mean interval of about 9 s per window. A window qualifies after 1.5 s, when it is fully open and not being dragged. There are at most 2 bubbles per window and 5 on the page. Sites favour thick parts of the gel (bottom, lower sides) and avoid corners, the area within 30 px of a drip root and hidden areas. A poke starts a small fast bubble 0.3 s later with a 60% chance, at the press point. A hard drag stop starts one or two.

**Interactions.** All pointer handling is passive and motion-only.

- **Hover lean:** a slow pointer within 60 px of the gel makes the nearest part lean up to 10 px toward it. The lean fades as the pointer speeds up and is gone by about 480 px/s.
- **Wake:** a pointer faster than 320 px/s crossing the gel sends a ripple through it. The strength grows with the speed.
- **Poke:** a left press on visible gel dents it and sends a ring ripple. Presses on windows, icons, widgets, the taskbar, menus or dialogs belong to the desktop and do not poke.
- **Strand pull:** after a poke, dragging the press past its threshold (at least 18 px) draws a thread from the gel. The thread thins as it lengthens and breaks into 2–4 beads when very thin. It snaps past 170 px, on release, or 2.5 s after it was pulled out. The tip becomes a drop, one or two satellites fall, and the base recoils with a short overshoot.
- **Drop merge:** a falling drop that enters another window's gel merges into it and sends a ripple. A drop cannot merge into the window it came from during its first 0.6 s.
- **Taskbar splat:** a drop that reaches the taskbar's top edge lands as a splat. It spreads with a short wobble and fades over its last 1.2 s of a 2.2–4 s life. Splats that touch merge.
- **Drag fling:** dragging a window swings its drips like pendulums. A hard stop (speed from at least 520 px/s down to below 40 %, at most once per 1.2 s per window) flings ripe drips, 2–4 droplets and 1–2 small bubbles off the leading edge.
- **Open ooze:** a newly opened window's gel oozes out from nothing to full size in about 0.5 s, with a slight overshoot. A closing window drops five droplets from its bottom corners.
- **Sounds:** a burst and a snap are the only events that make a sound (see *Effect sounds* above). The simulation queues `{ type: 'burst', x, y, base }` when a bubble bursts and `{ type: 'snap', x, y, length }` when a strand parts, at most 12 unread. The bridge drains them after each update, and `soundCue()` maps them to `slime.pop` (small below 6 px base radius, medium below 9 px, otherwise large) or `slime.snap` (small below 60 px length, medium below 110 px, otherwise large), with a strength of 0.35 to 1 that grows with the size. The bridge adds a pan from x (at most 0.8 either way) and calls `DesktopSounds.play`; it does nothing in static mode, while the page is hidden, or when the sound system is missing. Bursts behind a higher window or an overlay, spray, drops, splats, craters and the still bubble of static mode are silent.

**Budgets.**

- Free drops 72 and spray 24, in separate pools. The oldest drop is removed when a pool is full. Splats 12.
- Bubbles 5 on the page and 2 per window. One strand at a time.
- Occluders 24 per window: windows at or above its z-order, and solid overlay masks. Overflow merges into one bounding box, so content stays protected. Under-rectangles 16.
- WebGL2 draws the 16 topmost windows. Each window uses up to 5 strip quads and never a full-window quad. Drops and spray share one instanced draw, splats another. The stencil holds up to 1024 overlay rectangles.
- Gel radius 10–44 px (`MIN_GEL_RADIUS`, `MAX_GEL_RADIUS`). Spring node displacement up to 18 px.
- Device pixel ratio capped at 1.5 in motion and 1.25 in static mode. Backdrop textures at most 2048 px per side.

**Static mode.** When `options.motion` is false (Window animations is off or reduced motion is requested), the effect renders once per change, such as a resize, a scroll, a transition or a window event, instead of running a loop. The gel is drawn at full strength at once, with no fade-in. It uses the same material, with no pointer listeners, drops, strands or ambient bubbles. Each window keeps one deterministic, half-grown bubble. Motion-only commands return `null`.

**Commands and diagnostics.** The host's `command()` reaches these Green Slime commands:

- `command('bubble', { windowId?, at?: { x, y }, base?, fast? })` spawns a bubble now and returns its id, or `null`.
- `command('poke', { x, y })` applies a poke at that point and returns the window id, or `null`.
- `command('drop', { x, y, vx?, vy?, r? })` adds a falling drop and returns `true`, or `null` without numeric `x` and `y`.
- `command('quality', { scale })` pins the render scale between 0.25 and 1, turns off the adaptive watch and returns the scale. It also works in static mode.

`inspect()` returns `ready`, `renderer` (`webgl2` or `canvas2d`), `backdrop` (`texture`, `translucent` or `loading`), `backdropReason`, `qualityScale`, `contextLost` and `error`, which holds the reason for a fallback. WebGL2 timings and counters are `fade`, `gpu`, `compileMs`, `blockedMs`, `parallelCompile`, `firstRenderMs`, `lastRenderMs`, `averageRenderMs`, `drawCalls` and `quadCount`. Frame and mask counters are `frameCount`, `rafPending`, `windowCount`, `maskCount` and `maskRefreshCount`; `soundEvents` counts the sounds handed to `DesktopSounds.play` (the sound system decides what is heard). Simulation counters are `dropCount`, `activeDrops`, `sprayCount`, `activeSpray`, `splatCount`, `activeSplats`, `absorbedDrops`, `bubbleCount`, `activeBubbles`, `bubbleBursts`, `bubbleStages` (live per stage), `bubbleStageEntries` (entries per stage since start), `strandCount`, `strandSnaps`, `activeStrands`, `pokeCount`, `eventCount` (bursts and snaps queued for sound), `rippleEnergy`, `surfaceCount`, `surfaceNodeCount` (windows × 32) and `maxDisplacement`.

### Voxel World

Voxel World shows a harbour city built from small cubes: a domed cathedral above red roofs, a gorge with a waterfall and a bridge, a lighthouse, cherry trees and sailing boats in a turquoise lagoon. Its effect is registered as `voxel_world` and declares `staticFx: true`, so reduced motion keeps a still picture (see *Effects API*).

**Harbour.** With the theme wallpaper, the city renders on its own canvas, `.vd-fx-voxel-scene`, fixed at z-index -1 like the live wallpapers. The city itself is path-traced once in Blender, from one camera and with one picture per light: sky, morning sun (also the moon), high sun, evening sun and lamps. The shader mixes these pictures with the light of the current hour. Depth, water and material classes come from a further data picture. Everything that moves is drawn live:

- waves with the reflection of the city, sun glitter and light bars under the lamps;
- the waterfall with its spray, mist over the water, drifting clouds and rays of the evening sun;
- one ship and three sloops, swaying trees and flags, chimney smoke, gulls and blossom petals;
- at night stars, lit windows, the sweeping light of the lighthouse and floating paper lanterns.

A terrace with a cherry tree stands out of focus in the foreground. The pointer shifts the layers gently (parallax).

**Light of the day.** `moodAt(hour)` in `voxel-harbour-scene.js` interpolates nine moods over the local clock, from night over dawn, noon and the golden hour to lantern light. The value `--vd-theme-voxel-dusk` on the body carries the strength of the lamps (0 by day, 1 at night), and the lanterns of the taskbar follow it, also with another wallpaper.

**Shell.** Windows have ivory plaster bodies in a limestone moulding with a brass line. The moulding, the thinner frame of menus and dialogs and the taskbar shelf are rendered from the same cubes in Blender and stored as nine-slice images in `ui/img/themes/voxel-world/ui/`. The taskbar is a stone shelf with two lanterns, ivy and moss. Under a maximised window its decoration stays inside the shelf. On narrow screens the lanterns go, and touch phones get a floating plaster tray.

**Cubes.** `voxel-harbour-blocks.js` draws all cube effects on `.vd-fx-voxel-blocks` in the effect layer:

- an opening window is assembled from cubes that fly to its frame;
- a closing window crumbles, and the cubes land on the taskbar shelf; minimising sheds fewer of them;
- maximise, snap and restore send a short ring of cubes out of the frame;
- a hard drag sheds crumbs, and so does putting a window down on the shelf;
- a click on the empty desktop throws up a few crumbs and petals, at most once per 350 ms. A mouse or pen click does it on press. A touch does it on release, and only for a tap: it must end within 500 ms, move less than 8 px and not be cancelled, so the start of a pan or a pinch does nothing.

They play `window.fracture` and `window.impact`, as listed under *Effect sounds*.

**Wallpaper and fallback.** The image `/img/wallpapers/themes/voxel_world.webp` is a frame of the harbour at the golden hour. It shows while the pictures load, on software WebGL (SwiftShader, llvmpipe and similar) and without WebGL2. The shell looks the same then, because it does not depend on WebGL. With any other wallpaper, the theme keeps the shell and the cubes and builds no harbour.

**Performance.**

| Level | Resolution | Frame rate |
| --- | --- | --- |
| 0 | 100 % | 40 fps |
| 1 | 78 % | 30 fps |
| 2 | 58 % | 24 fps |

- The level follows the achieved frame cadence: slow frames step down, a long run of fast frames steps back up.
- Large screens (more than 2150 device pixels) load the 3072 x 1728 pictures, all others the smaller `-m` set.
- While a window covers more than 98.5 % of the desktop, the harbour draws one frame per second. It pauses while the page is hidden.
- With reduced motion or disabled animations, the harbour shows one still picture for the current time of day, refreshed every minute, and no cubes fly.

**Commands.** Tests and screenshots drive the harbour through `AuraDesktopThemeFx.command(name, payload)`:

- `voxel.time` `{hour: 0..24 | null}` sets or clears a fixed hour.
- `voxel.freeze` `{t: seconds | null}` freezes the clock of everything that moves.
- `voxel.quality` `{level: 0..2 | null}` locks the quality level.

`AuraDesktopThemeFx.inspect()` returns `renderer` (`webgl2`, `poster` or `none`), `software`, `rendererReady`, `blockCount`, `blocksSpawned`, `blocksLanded`, `blockSamples`, `maxBlocks`, `rafPending`, `windowCount`, `coverage` and `error`. Its `scene` reports `ready`, `lost`, `frames`, `tier`, `hour`, `dusk`, `stars`, `quality`, `frozen`, `canvas`, `costMs`, `boats` and `running`. Set `window.__auraVoxelSoftwareGL = true` before the theme starts to draw the harbour on software WebGL anyway.

**Files.** In `ui/js/desktop/theme-fx/`:

- `voxel-harbour-shaders.js`: GLSL of the light mix, the view, the sprites and the cubes
- `voxel-harbour-scene.js`: light of the day, boat lanes, pictures, quality and the frame
- `voxel-harbour-blocks.js`: flying and falling cubes
- `voxel_world.js`: orchestrator, registered with fx-core

The pictures are in `ui/img/themes/voxel-world/`, their Blender sources in `assets/voxel-harbour/world/`. The symbols are described in `documentation/desktop-icon-themes.md`. `assets/voxel-harbour/AGENTS.md` owns the workflow for both.

**Tests.**

- `node scripts/test-ui-regressions.mjs` covers the light of the day, the boat lanes and the limits of the cubes. It needs no browser.
- The browser tests in `ui/desktop_experience_themes_browser_test.go` need `AURAGO_RUN_BROWSER_SMOKE=1`.
- The screenshot run writes the day cycle, a poster frame, framed windows and the cubes to the ignored `reports/desktop-experience-themes/voxel/` folder:

```bash
AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_THEME_RECORDINGS=1 go test ./ui -run '^TestDesktopVoxelWorldCloseUpsBrowser$' -count=1 -timeout 10m
```

### Orbit

Orbit has two parts: a live 3D space scene behind the shell and a calm graphite skin, the flight deck of the ring station. The effect is registered as `orbit` and declares `staticFx: true`, so reduced motion and disabled animations keep a still picture (see *Effects API*).

**Scene.** The scene draws on one canvas, `.vd-fx-orbit-scene`, at z-index -1, behind the whole shell. It is built only with the Orbit wallpaper and fades in when its first picture is finished. It shows:

- a gas giant at the right edge, with cloud bands that flow, a lit limb with a thin blue atmosphere, and a night side;
- its rings, with gaps, the shadow of the planet and thousands of single pieces of ice in the foreground;
- a space station with a turning habitat ring, lit windows, solar wings and position lights;
- a courier ship on a 150 s round trip: docked, out over the planet and back;
- a small moon, stars and a dim band of the galaxy.

**How it stays smooth.** The scene is raw WebGL2 without a library. The slow parts (sky, planet, rings, moon) are painted in thin strips into a backdrop picture, and two finished backdrops are cross-faded. A display frame copies that picture and adds only what moves fast: ring ice, station, ship and lights. Three rules keep the desktop itself fast, and `TestDesktopOrbitBrowser` checks them:

- No surface of the skin uses `backdrop-filter`. The scene changes all the time, so a blur over it would be computed again for every frame.
- The effect writes no style, attribute or custom property outside its own canvas while the pointer moves or a window is dragged. A property on `<body>` restyles the whole desktop.
- A window that covers more than 98.5% of the desktop above the taskbar puts the scene to rest. It also rests while the page is hidden.

**Quality.** The scene first measures the natural pace of the display, then follows it. It steps down only when frames take clearly longer than both that pace and the wanted one, so a slow remote screen alone is no reason. It steps back up after a long run of quick frames.

| Level | Picture size | Frames per second | Pieces of ring ice |
| --- | --- | --- | --- |
| 0 | full, device ratio up to 2, at most 3840 px per side | up to 60 | 14000 |
| 1 | 80% | up to 60 | 10000 |
| 2 | 66% | up to 30 | 6500 |
| 3 | 50% | up to 30 | 3500 |

**Interaction.** A click on the bare desktop sends a signal. What it hits decides the picture and the size of the `orbit.ping` sound, panned to the click position: lightning in the clouds of the planet (`large`), a wave that runs through the rings (`medium`) or a flash in the sky (`small`). Pings are at least 350 ms apart. Clicks on windows, icons, widgets, bars, menus, dialogs and controls do nothing. A mouse or pen signals on press; a touch only as a tap of at most 500 ms and 8 px. Without motion there are no signals.

**Shell.** Graphite hull plates (`#12161e` to `#232b38`) with one light edge, ivory text (`#edf0f4`), ice blue (`#8cc8ff`) with near-black text as accent, and warm window light (`#f0ab62`) for the focused window and the active task button. Barlow Condensed sets titles and labels, Geist the text. Windows, menus and panels move for at most 240 ms with transform and opacity only.

**Wallpaper and fallback.** `/img/wallpapers/themes/orbit.webp` and the upright `orbit-portrait.webp` are still pictures of the scene at t = 87 s (set in `css/desktop-wallpaper-themes.css`). They show while the scene loads, on phones, without WebGL2 and with a software renderer (SwiftShader, llvmpipe, lavapipe, softpipe, or a GPU string that contains "software" or "basic render"). `window.__auraOrbitSoftwareGL = true` lets the scene run anyway; the browser tests use it. A lost WebGL context hides the scene, and the restored one builds it again. With another wallpaper the theme has no scene. Reduced motion and disabled animations show one still picture and run no loop.

**Commands.** Tests and screenshots drive the effect through `AuraDesktopThemeFx.command(name, payload)`. Without a scene every command returns `null`.

- `orbit.freeze` `{t: seconds | null}` holds the scene clock at `t`, or releases it.
- `orbit.quality` `{level: 0..3 | null}` locks the quality level, or releases it.
- `orbit.ping` `{x, y}` signals at that point, even inside the 350 ms interval, and returns `'planet'`, `'rings'` or `'sky'`.
- `orbit.capture` `{type, quality}` returns the scene as a data URL in canvas size.
- `orbit.finish` draws one frame and waits until the graphics chip has finished it, for measurements.

`AuraDesktopThemeFx.inspect()` reports `renderer` (`webgl2`, `poster` or `none`), `coverage`, `pings` and `scene` (backend, GPU, frames, quality, canvas size, `displayMs`, `costMs`, covered, courier and composition).

**Files.** In `ui/js/desktop/theme-fx/` unless noted, loaded by the `desktop-theme-fx` bundle in this order:

- `orbit-stage.js`: DOM-free composition, hit test, rings, ring ice, stars and the flight plan of the courier;
- `orbit-shaders.js`: the GLSL sources;
- `orbit-models.js`: loads the model file, meshes, instances and lights;
- `orbit-scene.js`: the renderer, its pace and the quality ladder;
- `orbit.js`: the connection to the desktop, registered as `orbit`;
- `ui/img/themes/orbit/`: cloud map, flow map, surface noise and models, built by `assets/desktop-theme-orbit/` (see its `README.md`);
- `ui/css/desktop-theme-orbit.css` and `ui/css/desktop-materials-orbit.css`: skin and app materials;
- `ui/js/desktop/sound/theme-orbit.js`: the sound theme (data only; see *Matching cursors and sounds*).

`orbit-runtime-entry.js` and `ui/js/vendor/desktop-themes/orbit-runtime.js` carry the Orbit name for historical reasons only: they are the Three.js bundle of Dimension. Orbit does not load them.

**Tests.**

- `node scripts/test-ui-regressions.mjs` covers the stage: composition at several screen sizes, hit test, rings, ring ice and flight plan.
- `node scripts/test-desktop-theme-orbit-assets.mjs` checks pictures and models: sizes, offsets, indices and named points. `npm run check:desktop-themes` runs it too.
- The browser tests in `ui/desktop_theme_orbit_browser_test.go` need `AURAGO_RUN_BROWSER_SMOKE=1`: behaviour, reduced motion, software fallback, context loss and quality ladder.
- `TestDesktopOrbitPosterBrowser` renders both posters again. It needs `AURAGO_ORBIT_POSTER=1` and FFmpeg. Run it after visible scene changes and renew the gallery preview.
- Frame rates are measured by hand on real graphics chips, at rest, with a moving pointer, with open windows and while a window is dragged. At 2560×1440 the target is the pace of the display in all four cases, also on an integrated chip.

### Minimal

Minimal is a light or dark theme of paper or graphite, hairlines and typography. It has no effect layer (`fx: false`). Its scheme follows `appearance.minimal_mode`, which is Light by default. Settings shows **Minimal appearance** while the theme is selected. The accent is the ink itself: `#161616` in Light and `#EDEDED` in Dark.

- **Type.** Geist. Window titles are uppercase with wide tracking.
- **Surfaces.** Windows are flat, with no blur and no gradients. One soft shadow lifts the active window and the floating panels. Everything else is a hairline.
- **Icons.** Grayscale at rest. They take their colour under the pointer.
- **Motion.** Calm fades of 100 to 200 ms, with a few pixels of travel.
- **Wallpaper.** *Minimal* is a CSS gradient of paper or graphite with a faint light. It follows the scheme.
- **Cursors and sounds.** System cursors and the Crystal sound set.

The skin file has two root rules. The plain root rule holds the Light palette, and `.desktop-body[data-theme="minimal"][data-scheme="dark"]` holds the Dark palette (see *Token Contract*).

### Add a Theme

1. Add one descriptor line to `DESKTOP_THEMES` in `ui/js/desktop/core/theme-runtime.js`, keys in registry order, with `thumb: '/img/themes/<id>.svg'`.
2. Add the same id at the same position in `DesktopThemeIDs()` in `internal/desktop/themes.go`.
3. Create `ui/css/desktop-theme-<id>.css` with the root rule and the full token set. List it in the `desktop-shell.bundle.css` entry of `cssBundles` in `scripts/build-ui-bundles.js`, after `desktop-wallpaper-live.css` and before `desktop-polish.css`. Also create `ui/css/desktop-materials-<id>.css` with every `--vd-mat-*` token and list it in the same entry, after the skins and before `desktop-cursors.css` (see App materials).
4. If `schemeSetting` is set, the skin also needs the dark root rule `.desktop-body[data-theme="<id>"][data-scheme="dark"]` that sets `color-scheme: dark` (see *Token Contract*). A new scheme setting also needs its key in the allowed list of `ui/desktop_theme_registry_test.go`, a light and dark setting in `internal/desktop/types.go` and a label in `SCHEME_MODE_LABELS` in `ui/js/desktop/core/settings-catalog-runtime.js`.
5. If `fx: true`, create `ui/js/desktop/theme-fx/<id>.js` and list it in the `desktop-theme-fx` bundle after `fx-core.js`. A theme with several parts lists them in order, with the entry file last (Orbit has eight parts, with `orbit.js` last).
6. Create `ui/img/themes/<id>.svg` (schematic, at most 8192 bytes).
7. Add `desktop.settings_theme_<id>` and `desktop.settings_theme_<id>_desc` to all 16 `ui/lang/desktop/*.json` files.
8. Run `npm run build:ui`, then the tests below.

### Dimension model

The scene uses the local Three.js runtime. The theme module registers its procedural meshes in the shared sculpture stage. The stage renders the Start button, title ornament and a shared bezel for the window buttons before drawing the wallpaper. A custom wallpaper skips the large scene. Each decorative canvas ignores pointer events. The renderer sleeps once a pointer movement or window action settles and releases its context when stopped.

Rebuild the UI bundles after editing geometry, lighting or cameras. The export test renders five WebP files, including a separate portrait composition for narrow screens. Set AURAGO_SCULPTURE_POSTERS to an absolute output directory and copy the reviewed files to ui/img/wallpapers/themes/. Both commands run from the project root.

```sh
AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_SCULPTURE_POSTERS="$PWD/reports/sculptures" go test ./ui -run '^TestDesktopSculptedPostersBrowser$' -count=1
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopSculptedThemesBrowser$' -count=1
```

### Tests and Commands

```bash
npm run build:ui                                   # regenerate the bundles
npm run check:ui                                   # fail when a generated bundle is stale
npm run check:desktop-themes                       # cursors, XP icons, pinned vendor and UI bundles
go test ./ui -run DesktopTheme -count=1            # registry, CSS contract, thumbnails, bundle order, layering
go test ./ui -run DesktopAppMaterials -count=1     # app material tokens, file rules, contrast, bundle order, app adoption
node scripts/test-ui-regressions.mjs               # Node suite, no browser; includes the Green Slime simulation and the Orbit stage
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run DesktopTheme -timeout 30m
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '(TestDesktopGreenSlime|TestDesktopLivingMaterials|TestDesktopExperience)' -count=1 -timeout 30m
AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_THEME_RECORDINGS=1 go test ./ui -run '^TestDesktopGreenSlimeCloseUpsBrowser$' -count=1 -timeout 10m
node scripts/test-desktop-theme-orbit-assets.mjs    # Orbit pictures and models (also in check:desktop-themes)
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopOrbit' -count=1 -timeout 15m
AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_ORBIT_POSTER=1 go test ./ui -run '^TestDesktopOrbitPosterBrowser$' -count=1 -timeout 15m
AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_ORBIT_POSTER=1 go test ./ui -run '^TestDesktopOrbitPosterBrowser$' -count=1 -timeout 15m    # regenerates ui/img/wallpapers/themes/orbit.webp
AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_THEME_SWEEP=fruity,crazy go test ./ui -run TestDesktopThemeSweepBrowser -timeout 30m
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopThemeTokenContrastBrowser -count=1
go test ./ui -run TestDesktopAuditAppearanceBrowser -count=1
```

- The first command needs no browser. The sweep and Crazy reduced-motion tests skip unless `AURAGO_RUN_BROWSER_SMOKE=1` is set. The theme browser tests need Chrome or Edge.
- `AURAGO_THEME_SWEEP` limits the sweep to some registry ids. Sweep screenshots go to `reports/desktop-theme-sweep/`.
- `TestDesktopAuditAppearanceBrowser` writes the Standard and Fruity screenshots to `reports/desktop-audit-browser/`. A re-key of the Standard or Fruity shell tokens must leave them pixel-identical. A change to their app material sets (`desktop-materials.css`) is a visual change: review it with the survey harness instead.
- `TestDesktopThemeTokenContrastBrowser` measures, in the real shell, the status colours on the app, panel and strong panel surfaces and `--vd-accent-contrast` on `--vd-accent` for every theme (both schemes of a scheme-setting theme, every accent preset of a user-accent theme), at 4.5:1 or more, Standard and Fruity included.
- `TestDesktopCrazyThemeHonoursReducedMotionBrowser` checks in a browser that Crazy keeps one still layer without motion.
- The experience tests (`TestDesktopExperience*`) verify close guards, atomic settings, real geometry/rotation/Rapier collisions, pixel occlusion, static fallbacks and cleanup. `TestDesktopLivingMaterialsIdleBrowser` runs Green Slime: its material must keep changing at idle, and its drips must detach without input. The `TestDesktopExperienceSketchbook*` tests cover the board and the pencil work of Electronic Dreams, `TestDesktopExperiencePaperTheatre*` the stage and the window acts of Crazy.
- `TestDesktopGreenSlime*` checks the slime springs, the attached membrane (WebGL2 on the green_slime wallpaper, WebGL2 translucent on another wallpaper, and Canvas 2D) and the six-window budget. Pixel checks copy the effect canvas with `drawImage` first, so they read either renderer.
- The WebGL2 subtests of the membrane test and the interaction and close-up tests need a GPU. They skip when the browser reports SwiftShader, llvmpipe, lavapipe, softpipe or another software renderer, because the gel falls back on software GL by default. The Canvas 2D subtest always runs.
- `TestDesktopGreenSlimeInteractionBrowser` runs one WebGL2 stage (settings and files windows at 1920×1080) with five subtests, in order: a forced bubble through all five stages (the stage counters rise, 3–7 micro-droplets per burst, at most 5 bubbles and 2 per window, all healed, and every visible burst asked a stubbed `DesktopSounds.play` for one `slime.pop`); a strand pulled with the real mouse (it snaps and leaves a drop, the window does not move, no marquee appears, one `slime.snap` is requested with a pan to the left); drops that merge into a lower window and splat on the taskbar edge until the splat clears (silent); a burst heard through the real sound system, with desktop sounds on and the sound theme following Green Slime; and a forced WebGL context loss that must end on Canvas 2D with one canvas and one layer. It needs `AURAGO_RUN_BROWSER_SMOKE=1`.
- `TestDesktopGreenSlimeCloseUpsBrowser` writes review images into the ignored `reports/desktop-experience-themes/slime/`: 1× full frames and 2× to 8× crops of the frame, corners, edges, drips and overlaps; one bubble through its stages, with contact sheets; the burst; a strand; drops; a taskbar splat; static crops; and `gl-ref-*` crops of the wallpaper's own gel beads for comparison. It needs `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_THEME_RECORDINGS=1`, a GPU and about a minute. It asserts that every stage is reached and that the page reports no errors, not how the images look. The `TestDesktopGreenSlime` pattern in the command block also matches it; without `AURAGO_THEME_RECORDINGS=1` it skips.
- The membrane and six-window tests write `green-slime-attached-<label>.png` (labels `webgl2`, `webgl2-translucent`, `canvas2d`), `green-slime-corner-<label>.png` and `green-slime-six-windows.png` to the ignored `reports/desktop-experience-themes/` folder. The close-ups go to the ignored `reports/desktop-experience-themes/slime/` folder. `AURAGO_THEME_RECORDINGS=1` gates the close-ups and the motion GIF test (`TestDesktopThemeMotionRecordingsBrowser`, into `reports/desktop-experience-themes/motion/`), not the membrane or six-window screenshots.
- Add `AURAGO_THEME_RECORDINGS=1` and run `TestDesktopThemeMotionRecordingsBrowser` to capture actual pointer-driven opening, dragging and closing as four GIFs in that report directory's `motion/` subdirectory. `AURAGO_BROWSER_MUTE_AUDIO=1` mutes the browser output while preserving Web Audio assertions.
- `AURAGO_RUN_DESKTOP_THEME_NEUTRALITY=1 AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopThemeNeutralityAgainstHeadBrowser -count=1` compares Standard and Fruity pixels with the committed HEAD bundles before committing a shell-token change; a change to the app material sets is expected to differ and is reviewed with the survey harness. It covers desktop/narrow viewports and both Fruity schemes.
- On Windows, set task-local `GOCACHE`, `GOTMPDIR`, `TEMP` and `TMP` if the default temporary directories are restricted. `AURAGO_DESKTOP_THEME_VENDOR_NODE_MODULES` can point the vendor check at an existing installation of the repository's pinned npm dependencies.
