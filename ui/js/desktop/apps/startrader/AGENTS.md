# StarTrader — Virtual Desktop game modules

Read this before you touch `ui/js/desktop/apps/startrader/`. The operator and feature guide is
`../../../../../documentation/startrader.md`; the player's chapter is
`../../../../../documentation/manuals/en/37-startrader.md`. The plan and the contract are
`../../../../../plans/2026-11-28-startrader-design.md` and `../../../../../plans/2026-11-28-startrader-contract.md`
(Part X4 decides where they disagree with earlier parts). The asset pipeline is `../../../../../assets/startrader/AGENTS.md`.

## What the game is

A built-in offline game: app id `startrader`, window global `StarTraderApp` (`render`, `dispose`, `debug`),
category `games`. Namespace `window.StarTrader`. Every file is one classic script in one IIFE. There are 98
modules in the load order; `app.js` is last. No ES modules, no dynamic `import(`.

## Load order: three places must agree

1. `assets/startrader/modules.json` is the order. It holds one row per file (`file`, `wp`, `kind`) and the
   vendor list. The test kit (`scripts/startrader-test-kit.mjs`) and the dev server read it.
2. `ui/js/desktop/core/module-loader.js`, the `startrader` entry: the six stylesheets and every script, in the
   same order.
3. `ui/desktop_startrader_test.go`: `startraderModuleCount` (currently 98) and the rule that `app.js` is last.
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

- No `.innerHTML`, no `eval(`, no `new Function`, and no `http://` or `https://` strings (the Go guard checks the first
  two and the URLs).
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
- `ui/lang/startrader/<locale>.json` is generated. Never edit it; run `node scripts/startrader-i18n.mjs`. The tool never
  fills a missing translation with English on disk. At run time the game falls back to English for a missing key.
- Names of places, people, factions and ships are generated and never translated.
- A translation must keep the placeholders of its English text; the Go parity test compares them.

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
| Credits, cargo, reputation, ranks, services | `player.js`, `player-services.js` |
| Crimes, status, fines, bribes, marques, scans | `law.js` (`CRIMES`, `BRIBE_BASE`) |
| Mission templates, chains, threat pools | `missions-data.js`; generation `missions-gen.js`; state `missions.js` |
| Hail trees and port talks | `dialogue-data.js`, `dialogue-data-port.js`; variables `dialogue-vars.js`; engine `dialogue.js` |
| Simulation constants | `sim.js` (`C`); flight `sim-flight.js`; weapons `sim-weapons*.js`; AI `sim-ai*.js`; traffic `sim-traffic.js`; hails `sim-hails.js` |
| Keys and pad buttons | `input.js` (`BINDINGS`, `CONTINUOUS`, `PAD_EDGES`); the flight actions `flow-space-actions.js` |
| States, overlays, transitions, autosave points | `flow.js` (`TRANSITIONS`, `OVERLAYS_IN`, `FORCED_AUTOSAVES`) |
| Flight loop, events routed to view, sound, HUD, law, missions | `flow-space.js`, `flow.js` (`routeEvent`) |
| Save export, import, slots, trimming | `save.js` (`K`); validation of a loaded world `save-clamp.js` |
| Settings keys and defaults | `flow.js` (`DEFAULTS`, `ENUMS`) |
| Music situations and templates | `music-tracks.js` (`SITUATIONS`, `ARCHETYPES`); host `music.js`; frame `strudel-player.js` |
| Ship and prop pictures, liveries | `ship-art.js` (`recolour`), `prop-art.js` (station rule, buoys) |
| Models, manifest, stand-ins | `models.js`, `models-props.js` |
| Atlas and sheets | `art.js` |
| Tactical and 3D view | `view2d*.js`; `view3d*.js` (quality tiers in `view3d.js`) |
| Star map | `map-view*.js`, `map-math.js`, `screens-map*.js`; route and course in `course.js` |
| Dock screens | `screens-hub.js`, `screens-market.js`, `screens-shipyard.js`, `screens-outfitter.js`, `screens-cantina.js`, `screens-admin.js`, `screens-status.js`, `screens-comm.js`, `screens-end.js` |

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

## Verify

```text
node --check ui/js/desktop/apps/startrader/<file>.js     # every changed file
npm run test:startrader                                  # i18n check, music suite, assets (--allow-missing)
node scripts/test-startrader-<area>.mjs                  # the suite of the area you changed (see the table in the feature guide)
node scripts/startrader-i18n.mjs                         # regenerate ui/lang/startrader/*.json after fragment edits
go test ./ui -run '(?i)startrader' -count=1              # registration, loader order, core rules, prefixes, locales
go test ./internal/server -run '(?i)startrader' -count=1 # the Strudel route
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestStarTraderStrudelBrowser -count=1   # needs Chrome or Edge
node scripts/startrader-dev-server.mjs                   # then open /harness in the browser (see the feature guide)
```

The Node suites print `PASS <name>` per check and exit 1 at the first failure. Suites that take `--allow-missing` report
files that are not on disk yet as pending.
