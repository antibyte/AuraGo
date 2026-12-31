# StarTrader: Virtual Desktop game modules

Read this before you touch `ui/js/desktop/apps/startrader/`. The operator and feature guide is
`../../../../../documentation/startrader.md`; the player's chapter is
`../../../../../documentation/manuals/en/37-startrader.md`. The plan and the contract are
`../../../../../plans/2026-11-28-startrader-design.md` and `../../../../../plans/2026-11-28-startrader-contract.md`
(Part X4 decides where they disagree with earlier parts). The asset pipeline is `../../../../../assets/startrader/AGENTS.md`.

## What the game is

A built-in offline game: app id `startrader`, window global `StarTraderApp` (`render`, `dispose`, `debug`),
category `games`. Namespace `window.StarTrader`. Every file is one classic script in one IIFE. There are 133
modules in the load order (56 core, 77 DOM); `app.js` is last. No ES modules, no dynamic `import(`.
The eight stylesheets are `css/desktop-app-startrader*.css`. Recorded music plays by default; the optional live synth uses
the Strudel frame served by `/api/desktop/startrader/strudel`.

## Load order: three places must agree

1. `assets/startrader/modules.json` is the order. It holds one row per file (`file`, `wp`, `kind`) and the
   vendor list. The test kit (`scripts/startrader-test-kit.mjs`) and the dev server read it.
2. `ui/js/desktop/core/module-loader.js`, the `startrader` entry: the eight stylesheets and every script, in the
   same order.
3. `ui/desktop_startrader_test.go`: `startraderModuleCount` (currently 133) and `startraderCoreCount` (currently 56), and the rule that `app.js` is last.
   The guard also compares the loader's script list with `modules.json`.

A new file needs a row in `modules.json` and a line in the loader, and the count in the Go guard changes with it.
A file that is split from another loads before the file it was split from (Part X4, rule 4). A new file keeps the
`<module>-<topic>.js` name. After a loader change, rebuild `ui/js/desktop/bundles/main.bundle.js` with the
repository's bundle build (`scripts/build-ui-bundles.js`; its `--check` mode verifies it).

## Core rules (DOM-free modules)

The modules whose `kind` is `core` in `modules.json` run in Node. The Go guard rejects these words in core files:
`window.`, `document.`, `Math.random`, `Date.now`, `performance.now`, `setTimeout`, `setInterval`,
`requestAnimationFrame`, `localStorage`. The test kit replaces `Math.random` and `Date.now` with throwing functions.

- All randomness comes from `ST.rng.stream(seed, ...labels)`. Use a new label for a new stream; never reuse one.
  `Math.random` only in presentation code, and only for visuals that do not change the simulation.
- State is plain data (numbers, strings, booleans, arrays, plain objects). No class instances, functions, typed
  arrays or cycles in `World` or `Sim`. Caches live outside the state (module-level `Map`s).
- Core modules return text descriptors `{ key, params }`, never display strings.
- Credits are integers; days are floats; sim distances are world units; sim time is seconds; angles are radians.
- Other modules are looked up at call time (`ST.economy.quote(...)`), never captured at load time.

## Rules for every game file

- No `.innerHTML`, `.outerHTML`, `insertAdjacentHTML` or `document.write`, no `eval(`, no `new Function`, no `import(`,
  no `XMLHttpRequest`, and no `http://` or `https://` strings (the Go guard checks all of them).
- `fetch(` only in `art.js`, `models.js` and `app.js` (the guard enforces this).
- A file stays below 1 000 lines. The guard logs a warning at 1 000 and fails at 1 100.
- The DOM is built with the `el` helper of `ST.kit` (`createElement` and `textContent`).
- `app.js` may read the desktop shell's class `vd-space-hidden`, never write it (Part X4, rule 2).
- A screen plays only the sound ids that are in `ST.sfx.NAMES` (Part X4, rule 8).

## Text keys and fragments

- Every visible string is a key `startrader.<area>.<name>`, matching `^startrader(\.[A-Za-z0-9_]+){2,}$`. Look it
  up with `t(key)`, or `fill(key, { name: value })` for `{name}` placeholders.
- The English source is `assets/startrader/i18n/en/<fragment>.json`, a flat object. Add a new key to the fragment
  that owns its family (Part X4, rule 3):
  - `startrader.law.status.*` and `startrader.law.crime.*`: `d.json`.
  - `startrader.sim.warp.*` and `startrader.sim.reason.*`: `e.json`.
  - `startrader.scenario.*`: `c.json`.
  - `startrader.stat.*`: `a.json`. `startrader.reason.generic`: `g1.json`.
  - `startrader.log.*` and `startrader.rumour.*`: the fragment of the package whose file uses them.
  - Names of hulls, goods, equipment and species (`startrader.hull.*`, `startrader.goods.*`,
    `startrader.equip.*`, `startrader.species.*`): `a.json`. Difficulty and help texts: `f1.json`.
  - Living space: signals `s1.json`; mining, deals and map `s2.json`; crew and dice `s3.json`; legends `s4.json`; flight bar, next step,
    picking and settings `s5.json`; the help pages "First steps" and "Adventures" `s6.json`.
- `ui/lang/startrader/<locale>.json` is generated. Never edit it; run `node scripts/startrader-i18n.mjs`. The tool never
  fills a missing translation with English on disk. At run time the game falls back to English for a missing key.
- Names of places, people, factions and ships are generated and never translated.
- A translation must keep the placeholders of its English text; the Go parity test compares them.
- A literal that ends in `.` or `_` is a key prefix built at run time. The Go parity test requires at least one key in
  `en.json` that starts with it.
- A missing translation, an empty value or a key that `en` does not have is a problem for `--check` and for the write
  mode (both exit 1). The game falls back to the English text at run time; the tool never writes English into a
  locale file.

## Presentation rules

- Every class and id starts with `stt-`, state classes included: `stt-is-selected`, `stt-is-disabled`, `stt-is-hidden`,
  `stt-is-open`, `stt-is-on`, `stt-is-off`, `stt-is-held`, `stt-is-none`, `stt-is-filled`, `stt-is-empty` (Part X4, rule 1).
  A bare `is-*` token is not allowed. Never `cc-` or `ad-` (ad blockers hide `ad-` classes; `TestStarTraderClassPrefixes`).
- Every selector lives under `.stt-app`. Motion sits in `@media (prefers-reduced-motion: no-preference)` and also honours
  the game's own `reducedMotion` setting.
- Fonts are only the ones already in `ui/fonts`.

## Where each kind of thing lives

| Kind of thing | File |
| --- | --- |
| Hulls: role, price, cargo, sale class, reputation, flight numbers, default fittings | `data-hulls.js` (the `TRADE`, `FLIGHT` and `FIT0` strings, `RULES`) |
| Goods: base price, volatility, legality, production and consumption | `data-goods.js` |
| Equipment: slot, tier, price, stats, weapon parameters | `data-equipment.js` |
| Species, merchant tempers, character ids | `data-species.js` (`TEMPERS`) |
| Scenarios (start hull, credits, debt) | `player.js` (`SCENARIOS`), texts in `c.json` |
| Difficulty and death outcomes | `world.js` (`death`), texts in `f1.json` |
| Universe, galaxy, system, dockable generation | `galaxy.js`, `galaxy-layout.js`, `galaxy-attrs.js` |
| Jump rules, lanes, fuel, gate fees, route planner | `galaxy-routes.js` |
| Factions, clans, territories | `factions.js`; relations and epochs in `diplomacy.js` |
| Prices, spreads, tax, haggling, legality | `economy.js` (constants `K`), `economy-trade.js` |
| Events, news, rumours | `events.js` |
| Merchants, officials, captains | `npc.js` |
| Credits, cargo, reputation, ranks, services, outfitter prices | `player.js`, `player-services.js` (`quoteItem`, `quoteRemove`) |
| Crimes, status, fines, bribes, marques, scans | `law.js` (`CRIMES`, `BRIBE_BASE`) |
| Mission templates, chains, threat pools | `missions-data.js`; generation `missions-gen.js`; state `missions.js` |
| Hail trees and port talks | `dialogue-data.js`, `dialogue-data-port.js`; variables `dialogue-vars.js`; engine `dialogue.js` |
| Simulation constants | `sim.js` (`C`); the player's own actions (hail, call for help, board, cloak) `sim-services.js`; flight `sim-flight.js`; weapons `sim-weapons*.js`; AI `sim-ai*.js`; traffic `sim-traffic.js`; hails `sim-hails.js` |
| Next step (flight bar and Enter) | `next-step.js` decides (`ST.nextStep.of`), `hud-actions.js` draws, `flow-space-actions.js` runs it |
| Aim assist | `sim-assist.js`; when it is on: `assistOn` in `flow-logic.js` |
| Clicking and hovering in flight | `view-pick.js` for both views |
| Signals | `signals-data.js` (the 20 events, choices, odds), `signals.js` (`K`, when and what), card `screens-signal.js` |
| Mining | `sim-mining.js` (`M`, `KINDS`); drawn by `view2d-wonders.js` and `view3d-wonders.js` |
| Crew, dice, legends, deals | `crew.js`, `dice.js`, `legends.js`, `deals.js`; screens `screens-crew.js`, `screens-dice.js`, `screens-legends.js`, `screens-market-deals.js`; shared parts in `ST.screensLife` (`screens-signal.js`) |
| Keys and pad buttons | `input.js` (`BINDINGS`, `CONTINUOUS`, `PAD_EDGES`); the flight actions `flow-space-actions.js` |
| States, overlays, transitions, autosave points | `flow-logic.js` (`TRANSITIONS`, `OVERLAYS_IN`, `FORCED_AUTOSAVES`, `MAX_OVERLAYS`); `flow.js` runs them |
| Flight loop, events routed to view, sound, HUD, law, missions | `flow-space.js`, `flow.js` (`routeEvent`); the flight actions and the strained jump question `flow-space-actions.js`; the loading card `flow-space-loading.js` |
| Save export, import, slots, trimming | `save.js` (`K`); validation of a loaded world `save-clamp.js` |
| Settings keys and defaults | `flow-logic.js` (`DEFAULTS`, `ENUMS`, `sanitize`) |
| Recorded music and effects | `music-recorded.js`, `sfx-samples.js`; gains and loops in `assets/startrader/audio/mix.json`; lasting flight sounds and cues `flow-space-audio.js` |
| Music situations and templates | `music-tracks.js` (`SITUATIONS`, `ARCHETYPES`); host `music.js`; frame `strudel-player.js` |
| Ship and prop pictures, liveries, the rules both views share | `ship-art.js` (`recolour`, `DAMAGE`, `wreckSpin`, `blastOf`, `stanceColor`), `prop-art.js` (station rule, buoys) |
| Models, manifest, stand-ins | `models.js`, `models-props.js` |
| Atlas and sheets | `art.js` |
| Tactical and 3D view | `view2d*.js` (the 2D sky in `view2d-sky.js`); `view3d*.js` (quality tiers in `view3d.js`); the sky colours of both views in `sky-palette.js` (`ST.skyPalette.of`) |
| Target brackets, hostile ticks and edge arrows (2D view and the 3D marker overlay) | `ST.viewMarks` in `view2d-ships.js` (`engaged`, `edge`, `bracket`, `tick`, `drawAll`); the 3D view passes its own projection |
| Star map | `map-view*.js`, `map-math.js`, `screens-map*.js`; route and course in `course.js` |
| Dock screens | `screens-hub.js`, `screens-market.js`, `screens-shipyard.js`, `screens-outfitter-model.js` (the outfitter's model and its quotes), `screens-outfitter.js`, `screens-cantina.js`, `screens-admin.js`, `screens-status.js`, `screens-comm.js`, `screens-end.js` |

## Janus, freight and flight

- `ST.janus` in `sim-services.js` owns the dock choices, swept gate passes, waves and time trials.
  `sim.js` starts the course on departures from a dock. Transient geometry lives on `sim.janus`.
  Only primitive `world.flags.janus*` values persist. Absent flags give the initial call in old saves.
  Only the record stage can pay out or start the twelve-day local supply effect.
- `screens-hub.js` commits dock choices. `hud-guide.js`, `prop-art.js` and `view3d.js` read the same
  gate index and wave position. `models.js` owns the cached relay GLB. Keep resource disposal with the owner.
  Both views use `sim-flight.js` for payload inertia. Test the course with `node scripts/test-startrader-janus.mjs`.
- `ST.economy.depth` reads current-system bids and marginal unit prices without creating market snapshots.
  `flow` uses neutral carrier costs. Include local reserve effects in the price cache key.
  The Janus strings live in the `startrader.hub.janus` family of `f2.json`.
- `ST.course.plot` keeps a validated optional system or body ID in `course.target`. Keep old paths without a target valid.
  `ST.simTravel.follow` uses normal travel, autopilot and jump rules. Only the course persists. Interrupt on manual control,
  threats, calls and signals. Marking a gate never authorizes payment. Ask in `gateAction` for each crossing attempt.
  Drop consent on cancellation or a changed flight. Test with `test-startrader-helm.mjs`.
- Quick travel retains the departure coordinates until drop-out. Exclude only the player from local collisions during
  the `travel` phase. Keep traffic, spool and arrival collisions live.
- `ST.simWeapons` owns projectile prediction, pulse cost and deflection. Share timings between the HUD and both views.
  `flow-space-audio.js` projects impact and flyby directions through the active view. Keep audio state out of saves.
- When touch controls are visible, name the buttons in flight hints. Keep landing and travel prompts clear of thumb
  controls in portrait and landscape. Check 320×568 and 568×320 with the guide on.
- `galaxy-routes.js` reuses outgoing jumps for one range and fuel rate per cached galaxy. Return
  copies of itinerary legs to callers and keep avoid lists local to each search. `galaxy-layout.js`
  keeps cumulative weights only for the fixed planet and moon tables. Keep draw order and seeds
  identical. Run `test-startrader-universe.mjs` for generation, route optimality and timing.

## Living space rules

- **Old saves load.** `world.player.crew` and the flags of signals, mining, legends and dice may be missing. A reader treats a missing
  field as "nothing yet". Never write a default into a loaded world just to read it.
- **Nothing new may move an old draw.** Signals, fields, lairs, candidates and dice use their own `ST.rng.stream` labels. The universe,
  the prices and the job boards of a seed stay as they were.
- **The screens show the rule, not a copy.** Odds, wages, deals and strength come from the core module that applies them.
- **Job handoffs.** Recheck chain exclusivity on acceptance, including cached boards. A full hold defers a passenger or
  rescue handoff until launch or another landing at the delivery port. Check space again before boarding survivors.
- **Navigation.** Ship courses follow the live entity through quick travel and approach. Losing the ship clears the course.
  Use `ST.routes.gateRadius` for the sim and both map projections. The belt affects the map bounds only.
- **Window activity.** Advance dialogue through the screen's `frame(dt)`. A jump hidden at any point returns to paused flight.
  Commit guide changes on tab switches so quitting from port saves them.
- **One name for one thing.** The setting and the button of the aim assist have the same text in every language, and a new key binding needs a
  help label and a row in the key table (`help-texts` in `test-startrader-ui.mjs`).
- **The assist never decides about the law.** It fires only at fair game (`fairGame` in `sim-assist.js`). The big button follows the same
  rule: against a patrol it offers to surrender (`truce` in `next-step.js`) until the captain has chosen the fight.
- **No harmless-looking way into a crime.** A call that counts as an attack or a crime when it is broken off (`ST.dialogue.binding`) has no
  end button; its replies say what they cost.
- `ST.deals.plans` excludes loss-making sales and protected cargo. Revalidate quotes in `execute`, use the real trades
  on a private copy and commit the complete order with its course. Keep the single-order destination (`ST.deals.bound`)
  as the fallback in `ST.nextStep.harbour` when no exact destination was chosen. A market launch sets the advertised buyer.
  Clear unaffordable quotes when the budget changes. Check planner availability on market refresh for the starter guide.

## Traps this project already hit

- **An OffscreenCanvas is not a DOM node.** `art.js`, `models.js`, `planet-art.js`, `prop-art.js` and `ship-art.js` create a
  canvas element whenever a document exists, because callers may put the result into the page. `OffscreenCanvas` is the
  fallback only when there is no document.
- **`rng.js` is frozen.** `hash32`, `mix`, `seedOf` and the mulberry32 generator decide every generated value. Changing a
  constant changes every universe, every save and every expected value in the tests. Add a new labelled stream instead.
- **Model sizes come from the manifest.** A ship's `length`, `width` and `height` come from `manifest.ships`, not from the
  hull catalogue. The 3D scale is `2 × hull radius / model length`.
- **Both views show the same things in the same place.** Positions come from the sim; the station rule is
  `ST.propArt.stationProp(body)` and the buoy places are `ST.propArt.buoys(sim)`; the livery is `ST.shipArt.recolour`. Change a
  rule in its helper, never in one view.
- **GLBs carry no `hp_*` nodes.** Hardpoints and engines are in the manifest only.
- **Ship pictures.** `top` and `side` are orthographic renders of the finished 3D model, so both views match; `hero` is the
  three-quarter painting the model was made from. The registered paintings are used for `top` and `side` only in the
  fallback path, when no VARCO model exists for the ship.
- **Missing art is normal.** Every consumer works with no manifest and no files (stand-ins and generated silhouettes). Do not
  make a missing file an error.

- **Prices have one rule.** `ST.player.quoteItem` and `ST.player.quoteRemove` are the outfitter's price rule, and
  `buyItem` and `sellItem` apply it. The screens show the quotes and never compute a price.
- **The debug API is behind a switch.** `StarTraderApp.debug` exists only when `window.StarTraderDebug === true` was set
  before `app.js` ran. The harness page sets it; the shipped desktop never does, so no shipped code may depend on it.
- **One game at a time.** A second StarTrader window runs nothing and writes nothing; it draws the card of `renderCard`.
  The desktop passes `setWindowBeforeClose`, `focusWindow` and `isActive` in the StarTrader branch of `renderAppContent`
  (`ui/js/desktop/core/menus-and-routing.js`). Every loop that runs by itself must stop while `isActive()` is false.
- **Autosave reasons.** Every autosave reason is listed in `FORCED_AUTOSAVES`, so the two-second gap of
  `AUTOSAVE_MIN_GAP_MS` applies to none of them. A reason that has to wait must be left out of that list on purpose.
- **Strained jumps.** The jump key asks the player before a lane hop with too little fuel (`strainAction` in
  `flow-space-actions.js`). `ST.sim.requestJump(sim, world, toS, { strain: true })` records the strain in `sim.end.strain`,
  and `ST.world.jump` applies it when it gets `strain` or finds `sim.end.strain`. Both must give the same result.
- **Stylesheets.** The Go guard refuses a remote `url()` in the StarTrader sheets. `desktop-app-startrader.css` uses two
  local font files. The film grain is not an image in a sheet: `ST.kit.installGrain` sets `--stt-grain-tile` on the game
  root, to a tile drawn on a canvas.
- **Escape sequences in written files.** The Write and Edit tools turn escape sequences typed into file content (a
  backslash followed by u, and a backslash followed by x) into the real characters. Once this put a NUL byte and a
  direction-override character into a test file. Build such characters in code with `String.fromCodePoint`, and after
  a change run `git ls-files --eol` and look for `-text`: git treats such a file as binary.

## Verify

```text
node --check ui/js/desktop/apps/startrader/<file>.js     # every changed file
npm run test:startrader                                  # i18n check, music suite, assets (--allow-missing)
node scripts/test-startrader-<area>.mjs                  # the suite of the area you changed (see the table in the feature guide)
node scripts/startrader-i18n.mjs                         # regenerate ui/lang/startrader/*.json after fragment edits
go test ./ui -run '(?i)startrader' -count=1              # registration, loader order, core rules, prefixes, locales
go test ./internal/server -run '(?i)startrader' -count=1 # the Strudel route
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestStarTraderStrudelBrowser -count=1   # needs Chrome or Edge
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopStarTraderBrowser -count=1               # the harness page, headless Chrome
node scripts/test-startrader-soak.mjs                    # a bot plays whole careers (ST_SOAK_DAYS, ST_SOAK_SEEDS, ST_SOAK_ONLY)
node scripts/startrader-dev-server.mjs                   # then open /harness in the browser (see the feature guide)
```

The Node suites print `PASS <name>` per check and exit 1 at the first failure. Suites that take `--allow-missing` report
files that are not on disk yet as pending.
