# AuraSaga: engine modules

## Purpose

This folder holds the AuraSaga text-adventure engine. Each module is a classic script in one IIFE that attaches to
the namespace `AuraSaga` (short `SG`); together they play a declarative story pack. The engine is a pure function:
`SG.engine.apply(pack, state, command) → { state, events }`. The 17 modules of phase P1 and eight more (`words`,
`sentence`, `offers`, `scene`, `pacing`, `interlude`, `log-core`, `prefs`) are DOM-free core modules that run in Node.
The other 26 modules of phase P2 are DOM modules: stage, widgets, audio, saves, screens and the desktop entry
(`app.js`). They consume the events of the engine and call only the frozen APIs. The server AI and the narrator
(P3) reach the game through five more DOM modules (see "Phase 3" below). `SG.ports` of phase 2 is gone; nothing
reads it.

## Ownership

- This guide owns the module rules of `ui/js/desktop/apps/aura-saga/`.
- Story packs, their text keys and the Markdown sources belong to `assets/aura-saga/AGENTS.md`.
- The frozen contract lives in section 2 of `docs/superpowers/plans/2026-12-04-aura-saga-p1-core-engine.md`: pack
  shapes, conditions, effects, state, command ids, events, text keys, module APIs, turn order, built pack and test
  kit. Section 7 of the plan lists what changed after the review; the code blocks of the plan's parts A–E show the
  first version, and where they differ from this folder, this folder is right. The design is
  `docs/superpowers/specs/2026-12-04-aura-saga-design.md`; the five stories are in
  `docs/superpowers/specs/2026-12-04-aura-saga-story-bible.md`. Both are git-ignored and live in the main checkout.
- Guards: `ui/desktop_aura_saga_test.go`, `ui/desktop_aura_saga_data_test.go` and `ui/desktop_aura_saga_registration_test.go` (Go),
  `scripts/aura-saga-test-kit.mjs` (Node vm sandbox, `check`,
  `summary`, `scanCore`, `scanDom`, pack and table loaders) and `scripts/aura-saga-dom-kit.mjs` (the fake browser).

## Local Contracts

### Load order

- `assets/aura-saga/modules.json` is the single source of the load order:
  `{ "version": 1, "base": "/js/desktop/apps/aura-saga/", "modules": [ { "file": "core.js", "kind": "core" } ] }`.
  `kind` is `core` or `dom`. The list has 56 rows; `app.js` is last. `ui/js/desktop/core/module-loader.js` carries the
  same list as a static array (the browser never reads `modules.json`), and `TestAuraSagaRegistration` fails when the
  two differ.
- P1 order (the first 17 rows): `core`, `rng`, `pack-schema`, `pack`, `rules`, `text`, `world`, `state`, `dialogue`, `commands`,
  `engine`, `triggers`, `lexicon`, `parser`, `director`, `ai-validate`, `save-core`.
- Every `.js` file in this folder is listed exactly once and every listed file exists (`TestAuraSagaModulesExist`).
  Add the row in the same commit as the file.
- Modules look each other up at call time (`SG.rules.test(...)` inside a function body), never at load time.

### File shape

- Line 1 is `/* AuraSaga <module>: <one-line summary>. DOM-free. */`, where `<module>` is the file name without `.js`.
- Then `(function (root) {`, `'use strict';`, `const SG = root.AuraSaga = root.AuraSaga || {};`. The last line is
  `})(typeof window !== 'undefined' ? window : globalThis);`.
- Classic scripts in ES2020: no ES modules, no build step, no dependencies.
- A module stays below 700 lines (`TestAuraSagaCoreModulesAreDOMFree`). The repo-wide guard
  `ui/desktop_js_line_budget_test.go` fails at 1100. Split before 700 and give the new file its own row in
  `modules.json`, before the modules that call it.

### Forbidden in core modules

Once the closing loader line is removed, a core module must not contain any of `Math.random(`, `Date.now(`,
`setTimeout`, `setInterval`, `requestAnimationFrame`, `document.`, `window.`, `localStorage.`, `.innerHTML`, `eval(`,
`new Function`, `import(`, `fetch(`, `http://`, `https://`. Comments count too, because the guard scans the raw source.
Inside the test kit sandbox, `Math.random` and `Date.now` throw.

### Purity and data

- No function mutates the `state` or `pack` it receives. Only the functions documented as working on a draft change
  data: `rules.apply`, `rules.pay`, `world.enter`, `dialogue.say`, `triggers.run` and `director.chronicle`. They
  change only the private deep copy that `engine.apply` or `engine.applyOption` made.
- `SG.pack.build` returns a deeply frozen pack with every default filled in (plan 2.11). No other module handles
  short forms.
- State and events are plain JSON data (plan 2.5, 2.7): no class instances, functions, `Map`s or cycles.
- All randomness comes from `SG.rng.fromSeed(seed, ...labels)`. Each new use gets a new label.
- Core modules emit text keys, never display strings: `saga.<story>.…` built with `SG.pack.textKey`, and
  `saga.ui.refuse.<why>` for generic refusals.
- Command ids, event shapes and the names of condition and effect nodes are exactly those of plan 2.3, 2.4, 2.6 and
  2.7. A new node, field or id form is a contract change.

### Clarifications to the contract

- A story verb with `target: 'none'` takes its cases from the `things.json` entry whose id equals the verb id. That
  entry needs a case without `with` and cannot stand in a place. Other story verbs require a matching target kind.
  The command id for a targetless verb is the bare verb id. It is listed while one of
  the cases matches and disabled while that case's cost cannot be paid. Case text key: `thing.<verb>.<verb>.<say>`.
- `look:<id>` falls back to `thing.<id>.look.default` or `person.<id>.look.default`. A carried item or a slot pool
  member uses `item.<id>.look`. The schema rejects collisions among things, people and inventory ids,
  including pool members granted by `give`. A slot-only find may share its thing id.
- An `enter` window (including the default trigger) needs at least one place in `at`.
- `dialogue.say` checks eligibility against the state before the turn increment and cost. Lines and effects run on the paid draft.
- Slot pool members need not be in `story.items`. `slot:<slot>+<item>` is listed once the flag `found_<item>` is set.
- The engine functions expect a state from `engine.start`, `engine.apply`, `engine.applyOption` or
  `saveCore.unwrap`. `state.normalise` is the only place that repairs a foreign state.
- Text that does not come from the pack (an AI fact, a loaded chronicle) is stored only after `SG.util.plainLine`.
- `triggers.run` knows five kinds: `start`, `enter`, `phase`, `command` and `option`. Repeating rules tick only in
  a `command` run.

## Phase 2: the playable surface

### Two kinds of module

- Core modules (`kind: core`) know no browser and have the header ending `DOM-free.` They are checked by
  `TestAuraSagaCoreModulesAreDOMFree` and by `scanCore` in the Node kit.
- DOM modules (`kind: dom`) have the header `/* AuraSaga <module>: <summary>. DOM. */`. They must have no top-level side
  effect besides `SG.<name> = …`, because the Node kit loads all 56 files into the one core sandbox, which has no
  `window`. `TestAuraSagaDomModules` and `scanDom` check header, size (below 700 lines), the forbidden list and the
  four seams below. The class prefix `sg-` is checked by `TestAuraSagaClassPrefix`: every class literal starts with
  `sg-`, and no class or selector is built from a pack id (ids go into `data-sg-*` attributes).
- Where a DOM module needs a browser feature, it asks a seam, so every feature has one owner:
  - `kit.js` owns `document.`, timers (`kit.clock.after`, `kit.clock.frame`), `performance.now`, `Date.now(`,
    `Math.random(`, `matchMedia`, `ResizeObserver` and `Intl.`. `kit.el` sets class and text only; `kit.attr` has an
    allow-list of attribute names, so nothing can set `on*`, `href` or `src`.
  - `net.js` owns `fetch(` and `new Image`. Paths come only from `net.paths.*`, which check every part and add `?v=`.
  - `save.js` owns `localStorage`, with a memory store when storage is off.
  - `audio.js` owns `AudioContext`.
- Why: a seam can be faked in one place, and the guards can forbid the rest. Do not widen a seam list to make a module
  pass; move the call into the seam.

### Testing a DOM module

- `scripts/aura-saga-dom-kit.mjs` is a fake browser: a small DOM, a manual clock, `fetch`, `Image`, `localStorage`
  (modes `ok`, `quota`, `throw`), `matchMedia`, `ResizeObserver`, a recording 2D canvas and a recording
  `AudioContext`. `loadApp(need, options)` loads the modules and returns `{ SG, env }`; `env.advance(ms)`,
  `env.frame()` and `await env.settle()` move time and promises; `click`, `pressKey` and `typeText` act like a user.
- A DOM suite is written like this: load the modules it needs, mount a root with `env.mount()`, build the widget,
  drive it with `click` and `pressKey`, advance the clock, then assert on the DOM (`env.byData`, `env.text`) or on the
  canvas recorder. Suites print one `PASS <name>` line per check; the check lists are in the plan and are complete.
- The fake has no layout and no CSS. Pixels, focus order, real audio, the real `ResizeObserver` and the real shell are
  proven only by the browser smoke `TestDesktopAuraSagaBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`, see Verification).
  Anything visual is checked there or by looking at a screenshot.

### Text comes from locale keys

- No module contains a display string. Chrome text is `T.t('shelf.begin')` (the UI table of the desktop language, key
  `saga.ui.shelf.begin`); play text is `T.p(key)` or `T.line(key)` (story override first, then the story-locale table).
  The play screen runs in the story locale: `ui-log`, `ui-input`, `ui-actions`, `ui-hud`, `ui-panels`, `ui-page` and
  `stage` use `T.p` only, even for their `aria-label`s; `T.t` belongs to `ui-shelf`, `ui-menu` and `flow` (shelf, menu,
  loading and error screens). A missing key gives an empty string and one console warning, so a typo is visible in the
  smoke test.
- The one exception is `shell.t('desktop.aura_saga_load_failed')` for the error screen shown before any table is loaded.
- A literal `'saga.ui.…'` and every `T.t('…')` must exist in `ui/lang/aura-saga/en.json`
  (`TestAuraSagaLiteralTextKeysExist`). Literals of the form `t('key', 'text')` and `t('key') || 'text'` are forbidden by
  repository tests. Add a key to `assets/aura-saga/i18n/en.json` first, then run `scripts/aura-saga-i18n.mjs`
  (see `assets/aura-saga/AGENTS.md`); never edit `ui/lang/aura-saga/<locale>.json` by hand.

### Frame loop and audio

- The stage draws only through `kit.clock.frame`, at most 30 frames per second, and only while something moves: a fade,
  a grade mix, a card, a moving effect, drift (with a picture) or an animated sprite. Otherwise it draws once per change
  and asks for no frames. `debug.snapshot().frames` counts draws, which is how the smoke test proves the idle stage is
  idle.
- Reduced motion means the desktop animation switch (`body[data-animations="false"]`), the system setting, or the app
  setting `motion`. Under it nothing moves: no particles, no drift, short fades, no slide. The stylesheet puts every
  transition under `prefers-reduced-motion: no-preference` and `data-sg-motion=full`.
- An inactive window (another desktop window has focus, the window is hidden or minimised, the page is hidden) stops the
  frame loop and suspends audio. `kit.watchActive` polls `shell.isActive()` every 400 ms because no event fires when
  another window takes the focus.
- The command line takes the keyboard only when `flow.canFocus()` is true (this window is active, no overlay is open); a
  change between the narrow and the wide layout calls `play.relayout()`, which re-marks the tabs (`panels.refresh()`).
- Pausing cancels unfinished click animations and buffered Enter while retaining typed drafts. A paused queue
  accepts no commands. After a flush, recheck whether the ending page has opened before processing input.
- Music cues can select packaged Ogg songs with a synth fallback. The first `pointerdown` or `keydown` in the app
  creates the `AudioContext` via `audio.unlock()`. Earlier calls store requests. Volumes are squared, then ramped with
  `setTargetAtTime`. At most 16 sound-effect voices play at once. The music scheduler is pumped by a timer, not by the
  frame loop, because frames stop with the stage.

### Where saves live

- `localStorage`, only through `save.js`, keys under `aurago.desktop.aura-saga.`: `settings.v1`, `progress.v1`,
  `save.<story>.<slot>.v1` (slots `auto`, `1`, `2`, `3`), `save.<story>.<slot>.v1.bak` (raw copy of a damaged slot) and
  `dev.v1` (`"1"` shows dev stories such as the probe on the shelf).
- The window closes through `shell.setWindowBeforeClose`; `app.js` flushes the autosave there and again in `dispose`.
  A closed window is not restored with the desktop session (`session-runtime.js`).
- Saves are validated on read (`save-core`, `log-core.clean`); text of a save never reaches the DOM as markup.

### Registration

- The app is registered in `internal/desktop/types.go` (`BuiltinApps`), `module-loader.js` (assets), `desktop-foundation.js`
  (glyph, global name), `menus-and-routing.js` (render branch), `window-shell-runtime.js` (size presets),
  `session-runtime.js` (no restore) and the 16 `ui/lang/desktop/*.json` files (`desktop.app_aura_saga`,
  `desktop.aura_saga_load_failed`). After a change to any `core/` file run `npm run build:ui`; the bundle is generated.
- The shell calls `AuraSagaApp.render(host, windowId, shell)` with `shell = { esc, t, api, readonly, notify, lang,
  isActive, setWindowBeforeClose, focusWindow }` and `AuraSagaApp.dispose(windowId)` on close.
- `ui/css/desktop-app-aura-saga.css` scopes every selector under `.sg-app`, has no `@import` and no remote `url(`, and reads
  the desktop material tokens (`--vd-mat-*`). Mind that `--vd-mat-card-color` and the like are *background* colours; text
  uses `--vd-text` or the `*-text` tokens (`TestAuraSagaStylesheetScoped`).
  The narrow layout reserves at least 80px for the canvas inside its frame. Short windows compact the controls
  while preserving four log lines. The main column scrolls when the content needs more space.
  `TestDesktopAuraSagaBrowser` checks the narrow layout with 431px of content height.

## Phase 3: the AI storyteller and the narrator

Contract: `docs/superpowers/plans/2026-12-05-aura-saga-p3-contract.md`. The server side is
`internal/aurasaga` and `internal/server/aura_saga_*.go`. The game plays without a model and without a voice: every
AI path ends in the hand-written text of phase 2, and no AI or narrator failure may stop a turn or hold the queue
longer than the waits below (450 ms for a window, 2500 ms for a spoken line).

### The five modules and their seams

- `ai-client.js` is the one owner of the calls under `/api/desktop/aura-saga/` (through `SG.net.send` and
  `SG.net.speech`; `fetch(` stays in `net.js`). It validates every answer with `SG.aiValidate` again, keeps the
  availability from `meta`, and owns the circuit breaker (3 failures in a row, a new one after 180 s and at every
  story start through `reset()`). `speak` ignores the breaker. Nothing else sends an AI request.
- `flow-ai.js` plans and holds the windows: `idle()` asks `SG.director.plan` after each turn, `take()` returns a
  cached answer at once, waits at most `WAIT_MS` (450) for an outstanding one or gives the fallback, `viewSteps`
  builds the step list of a window view. An answer for an instance that was taken is dropped.
- `flow-input.js` is what a typed sentence does (resolve, meta words, candidates, "not understood") plus the two AI
  paths: free talk in `talk` mode and the intent call in `explore` mode. One request at a time; `cancel()` runs
  first in `runOffer`, on Escape, in `pause` and in `dispose`. An enabled topic takes precedence over the generated
  reply, bundle and end flag. Pair the player's question with the rendered speaker lines from `runCommand` in
  history, skipping silent exchanges. `beginTurn` resets history when the conversation ends or the speaker changes.
- `narrator.js` turns log lines into speech requests. It never holds the story: it wraps the typing handle
  (`wrap`), gives a line up 2500 ms after the typing ended, reads the ending page (`read`) and keeps a clip cache.
  It keeps no story state; `vars` for a key are built from the state passed to it. `audio-voice.js` plays one
  decoded clip at a time on the `voice` bus and ducks music and ambience through `audio.duck`.
- Owners on `session`: `flow.js` makes `session.aiClient` and `session.narrator` once, next to `session.audio`, and
  disposes them with the app. The play flow and the menu reach both through `session`; nothing else creates one.
- `flow-play.js` keeps the turn loop; `exec('say')` has a second form for generated text (`text`, `ai`, `n`), and
  `beginTurn(res, command, forced, lead)` puts the optional `lead` steps in front of the planned ones.
- `ui-menu.js` draws the three rows (AI storyteller, Narrator voice, AI model) and the model page. It only asks `cb`
  (`ai()`, `models()`, `setModel()`, `refresh()`); a disabled row shows `saga.ui.set.why.<reason>`.
- The menu is a dialog inside its app. Make only previously interactive siblings inert while it is open. Tab wraps
  at the ends. Escaping shelf settings restores the opener. Keep the chosen decrease or increase control across
  redraws and name each button with its setting, direction and value. Verify `TestDesktopAuraSagaSettingsFocusBrowser`.
- A generated answer is data: strict validation, `textContent` only, an effect only through a bundle of the pack.
  A save keeps ids and the log, never a generated page; a window open at save time reopens with its fallback.
- Tests: `scripts/test-aura-saga-ai.mjs` and `scripts/test-aura-saga-voice.mjs` (fake fetch with `env.route`, fake
  audio decode) and the browser smoke `TestDesktopAuraSagaBrowser`, which answers the six routes with counted
  fixtures (`AURAGO_AURA_SAGA_SCREENSHOTS=<folder>` saves one PNG per station).

## Work Guidance

- Read plan section 2 before changing a module and implement its shapes exactly. To change the contract, update the
  plan first, then the modules, the tests and both AuraSaga guides, all in one change.
- Keep the Node suites lean: they print `PASS <name>` per check and end with `ok <n> checks in <ms> ms`. Values from
  the vm sandbox have foreign prototypes, so compare them after `JSON.parse(JSON.stringify(value))`.
- A change to a shared registration file also needs the tests of the other apps that read it as text: run
  `go test ./ui -run "(?i)(Registration|I18n|Materials|LineBudget|IconSize|BuiltinApp|StartMenu|Unkernel|Bundle|Shell)" -count=1`.
- Before editing a function, check its callers with `trail callers <symbol>` and confirm the affected modules in the source.
- New `AGENTS.md` files and everything under `docs/` are git-ignored: `git add -f <path>`, then `git ls-files <path>`.

## Verification

- All suites: `npm run test:aura-saga`
- `node scripts/test-aura-saga-kit.mjs`, `node scripts/test-aura-saga-rules.mjs`, `node scripts/test-aura-saga-text.mjs`,
  `node scripts/test-aura-saga-save.mjs`, `node scripts/test-aura-saga-engine.mjs`, `node scripts/test-aura-saga-parser.mjs`,
  `node scripts/test-aura-saga-director.mjs`, `node scripts/test-aura-saga-validate.mjs`,
  `node scripts/test-aura-saga-compile.mjs`, `node scripts/test-aura-saga-probe.mjs`, `node scripts/test-aura-saga-lint.mjs`,
  `node scripts/test-aura-saga-sim.mjs`
- `go test ./ui -run "(?i)(AuraSaga)" -count=1`
- Browser smoke (a real headless Chrome; start it from a normal shell, not from a sandbox):
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run "^TestDesktopAuraSagaBrowser$" -count=1 -timeout 30m`. The test emulates
  the motion preference itself, because headless Chrome inherits the Windows animation setting.

## Child DOX Index

None.
