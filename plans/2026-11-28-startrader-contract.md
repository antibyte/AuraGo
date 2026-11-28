# StarTrader — implementation contract

Date: 2026-11-28. Design: `plans/2026-11-28-startrader-design.md`. This file is binding for every work package (WP).
Part 0 (this part) fixes conventions, data shapes, the module list and file ownership. Parts A–M below fix the public
API of each work package. A module may call another work package only through functions listed in this contract.

## 0.1 Ground rules

- App id `startrader`; window global `StarTraderApp = { render(host, windowId, ctx), dispose(windowId), debug }`.
- Game folder `ui/js/desktop/apps/startrader/`. One classic script per module, one IIFE per file:

  ```js
  /* StarTrader <module>: <one line on what it owns>. DOM-free. */
  (function (root) {
      'use strict';
      const ST = root.StarTrader = root.StarTrader || {};
      // ...
      ST.<name> = { /* public API only */ };
  })(typeof window !== 'undefined' ? window : globalThis);
  ```

  Other modules are looked up at call time (`ST.rng.stream(...)`), never captured at load time. No ES modules, no
  `import(`, no `fetch(` outside `art.js`, `models.js`, `app.js` (dictionary) and `music.js` (none needed), no
  `http://` or `https://` strings, no `.innerHTML`, no `eval`, no `new Function`.
- Every `.js` file stays below 1 000 lines (hard repo limit 1 100). A WP that needs more adds a new file named
  `<module>-<topic>.js` and reports it; only the coordinator edits the loader list.
- **DOM-free core**: every module marked *core* in 0.4 must run in Node inside a `vm` sandbox with only
  `console, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, Date, Uint8Array, Uint16Array, Int16Array,
  Uint32Array, Float32Array, Float64Array`. No `window.*` APIs, no timers, no `Date.now()`, no `Math.random()` in
  core modules. All randomness comes from `ST.rng` streams (0.3). Presentation modules may use `Math.random()` only
  for visuals that do not affect the simulation.
- **State is plain data.** Everything inside `World` and `Sim` is JSON-serialisable (numbers, strings, booleans,
  arrays, plain objects). No class instances, no functions, no typed arrays, no cycles in state. Caches live outside
  state (module-level `Map`s keyed by seed/index) and can be rebuilt at any time.
- CSS class and id prefix `stt-` (never `cc-`, never `ad-`). All selectors are scoped under `.stt-app`. DOM is built
  with the `el` helper from `ST.kit` (createElement + textContent). Motion sits inside
  `@media (prefers-reduced-motion: no-preference)`; the game also honours its own `reducedMotion` setting.
- Texts: every visible string is a key `startrader.<area>.<name>` looked up with `t(key)` / `fill(key, params)`;
  placeholders are `{name}`. Core modules never produce display strings: they return `{ key, params }` text
  descriptors (`TextRef`). English source strings go into the WP's fragment file `assets/startrader/i18n/en/<wp>.json`
  (flat `{ "startrader.x.y": "text" }`, keys in the order they are introduced). Names of places, people, ships and
  factions are generated and never translated.
- Units: credits are integers. Days are floats (`world.day`). Sim distances are world units, time is seconds, angles
  are radians (0 = +X, counter-clockwise, y up in sim space; views map sim (x, y) to 3D (x, 0, −y)).
- Ids: galaxy index `g` 0…63; system index `s` within its galaxy; `systemId = 'g' + g + '-s' + s`;
  `bodyId = systemId + '-b' + bodyIndex`; a dockable has the id of its body; `factionKey = 'g' + g + '-f' + index`
  for majors and `'g' + g + '-c' + index` for pirate clans.
- Colours in state are `'#rrggbb'` strings.
- Tests: Node suites `scripts/test-startrader-<wp>.mjs` use `scripts/startrader-test-kit.mjs`
  (`loadCore(extraModules?) → sandbox.StarTrader`), `node:assert/strict`, print `PASS <name>` per check and exit 1 on
  the first failure. Tests read only tracked files.
- Makers do not change git state. They touch only the files their WP owns (0.5). The coordinator commits.

## 0.2 Text and formatting helpers (owned by WP-A, `core.js`)

```js
ST.VERSION = 1;                       // save version
ST.util = {
  clamp(v, lo, hi), lerp(a, b, t), invLerp(a, b, v), smooth(t), dist(ax, ay, bx, by), angleTo(ax, ay, bx, by),
  wrapAngle(a),                       // → (−π, π]
  turnToward(a, target, maxStep),     // shortest signed turn, clamped
  round(v, digits), sum(arr, fn), byId(arr),            // byId → plain object map
  deepCopy(obj),                      // JSON-safe copy
  text(key, params),                  // → TextRef { key, params }
  hex(r, g, b), rgb(hex),             // rgb → [r, g, b] 0..255
  mixHex(a, b, t), shadeHex(hex, amount)
};
```

## 0.3 Randomness (owned by WP-A, `rng.js`)

```js
ST.rng = {
  hash32(str) → uint32,                         // xmur3-style string hash
  mix(a, b) → uint32,                           // combine two uint32
  seedOf(seed, ...labels) → uint32,             // labels are strings or integers
  stream(seed, ...labels) → Rng,                // independent deterministic generator
  fromState(state) → Rng, 
};
// Rng (closure object, never stored in state):
//   next() → [0,1)   int(n) → 0..n-1   range(lo, hi) → float   irange(lo, hi) → int inclusive
//   chance(p) → bool   pick(arr)   weighted(arr, weightFn) → item   shuffle(arr) → new array
//   gauss() → ~N(0,1)   state() → uint32 (store this in state, restore with fromState)
```

The simulation keeps `sim.rng` (uint32) and reads/writes it through `ST.rng.fromState` every step, so a `Sim` can be
copied and replayed. `seed` arguments are the universe seed string or a derived uint32.

## 0.4 Module list and load order

`module-loader.js` loads `/js/vendor/aura-drift/three-runtime.js` first (three 0.186.1 as `window.AuraDriftThree`),
then these files from `/js/desktop/apps/startrader/` in this order. *core* = DOM-free.

| # | file | WP | kind | owns |
| --- | --- | --- | --- | --- |
| 1 | `core.js` | A | core | namespace, `ST.util`, `ST.VERSION` |
| 2 | `rng.js` | A | core | `ST.rng` |
| 3 | `names.js` | A | core | `ST.names` syllable name generators |
| 4 | `data-goods.js` | A | core | `ST.goods` commodity catalogue |
| 5 | `data-hulls.js` | A | core | `ST.hulls` hull catalogue |
| 6 | `data-equipment.js` | A | core | `ST.equipment` catalogue |
| 7 | `data-species.js` | A | core | `ST.species` species, tempers, character art ids |
| 8 | `galaxy.js` | B | core | `ST.galaxy` universe, galaxies, systems, bodies, dockables |
| 9 | `galaxy-routes.js` | B | core | `ST.routes` jump rules, hyperlanes, gates, route planner |
| 10 | `factions.js` | B | core | `ST.factions` faction generation, territories |
| 11 | `diplomacy.js` | B | core | `ST.diplomacy` relations simulation, ownership, war state |
| 12 | `ships.js` | C | core | `ST.ships` ship state, derived stats, fitting rules |
| 13 | `economy.js` | C | core | `ST.economy` markets, prices, trade |
| 14 | `events.js` | C | core | `ST.events` economic events, news feed |
| 15 | `npc.js` | C | core | `ST.npc` merchants, captains, officials |
| 16 | `player.js` | C | core | `ST.player` credits, cargo, reputation, ranks, services |
| 17 | `law.js` | D | core | `ST.law` crimes, legal status, scans, letters of marque |
| 18 | `missions-data.js` | D | core | mission templates |
| 19 | `missions.js` | D | core | `ST.missions` boards, tracking, completion |
| 20 | `dialogue-data.js` | D | core | conversation trees |
| 21 | `dialogue.js` | D | core | `ST.dialogue` conversation engine |
| 22 | `sim.js` | E | core | `ST.sim` create, step, bodies, ships, events |
| 23 | `sim-weapons.js` | E | core | `ST.simWeapons` shots, damage, pods |
| 24 | `sim-ai.js` | E | core | `ST.simAi` ship behaviours |
| 25 | `sim-traffic.js` | E | core | `ST.simTraffic` spawning and despawning |
| 26 | `sim-hails.js` | E | core | `ST.simHails` hail triggers and outcomes in the sim |
| 27 | `world.js` | C | core | `ST.world` create, clock, dock, launch, jump, arrive |
| 28 | `save.js` | C | core | `ST.save` export, import, migrate, slots (storage passed in) |
| 29 | `art.js` | I | dom | `ST.art` image and atlas loading |
| 30 | `portraits.js` | I | dom | `ST.portraits` character busts |
| 31 | `planet-art.js` | I | dom | `ST.planetArt` planet textures and 2D spheres |
| 32 | `ship-art.js` | I | dom | `ST.shipArt` ship sprites with livery |
| 33 | `sfx.js` | L | dom | `ST.sfx` WebAudio effects |
| 34 | `music-tracks.js` | L | core | `ST.musicTracks` Strudel pattern templates |
| 35 | `music.js` | L | dom | `ST.music` Strudel frame host |
| 36 | `ui-kit.js` | F | dom | `ST.kit` el helper, widgets, formatting |
| 37 | `input.js` | J | dom | `ST.input` keyboard, mouse, gamepad, touch |
| 38 | `hud.js` | J | dom | `ST.hud` flight HUD |
| 39 | `view2d.js` | J | dom | `ST.view2d` tactical canvas view |
| 40 | `models.js` | K | dom | `ST.models` GLB cache, manifest, stand-ins |
| 41 | `view3d-sky.js` | K | dom | sky, star, nebula |
| 42 | `view3d-planets.js` | K | dom | planets, rings, stations, belt |
| 43 | `view3d-ships.js` | K | dom | ship instances, livery, engines |
| 44 | `view3d-fx.js` | K | dom | shots, shields, explosions, pods |
| 45 | `view3d-post.js` | K | dom | composer, bloom, grain, grade |
| 46 | `view3d-hyper.js` | K | dom | hyperspace tunnel |
| 47 | `view3d.js` | K | dom | `ST.view3d` renderer, quality, cameras, lifecycle |
| 48 | `ship-viewer.js` | K | dom | `ST.shipViewer` turntable for the shipyard |
| 49 | `map-view.js` | H | dom | `ST.mapView` galaxy, system and universe canvases |
| 50 | `screens-title.js` | F | dom | title, new game, load, settings, help |
| 51 | `screens-hub.js` | F | dom | dock hub frame and tabs |
| 52 | `screens-market.js` | F | dom | market |
| 53 | `screens-shipyard.js` | G | dom | shipyard |
| 54 | `screens-outfitter.js` | G | dom | outfitter |
| 55 | `screens-cantina.js` | G | dom | cantina, mission board |
| 56 | `screens-admin.js` | G | dom | admin office |
| 57 | `screens-map.js` | H | dom | star map screen |
| 58 | `screens-status.js` | G | dom | ship status, cargo, news, log |
| 59 | `screens-comm.js` | G | dom | comm overlay for hails |
| 60 | `screens-end.js` | G | dom | game over, victory |
| 61 | `flow.js` | F | dom | `ST.flow` game state machine and main loop |
| 62 | `app.js` | F | dom | `StarTraderApp` window lifecycle |

Not in the loader list: `strudel-player.js` (WP-L, runs only inside the sandboxed frame).

Six stylesheets, all loaded by the app entry and all scoped under `.stt-app`:
`ui/css/desktop-app-startrader.css` (F1: custom properties, kit, title and menus),
`ui/css/desktop-app-startrader-hub.css` (F2: hub, market), `ui/css/desktop-app-startrader-screens.css` (G1),
`ui/css/desktop-app-startrader-talk.css` (G2), `ui/css/desktop-app-startrader-map.css` (H) and
`ui/css/desktop-app-startrader-flight.css` (J).

Files that later parts add to this list (for example `flow-space.js`, `screens-menus.js`, `view3d-cameras.js`,
`view3d-fx-particles.js`) are collected in the final loader order of Part X3.

## 0.5 Work packages and file ownership

| WP | scope | files (besides the modules of 0.4) |
| --- | --- | --- |
| A | foundation, catalogues | `scripts/startrader-test-kit.mjs`, `scripts/test-startrader-core.mjs` |
| B | universe, factions, diplomacy | `scripts/test-startrader-universe.mjs` |
| C | ships, economy, events, NPCs, player, world, save | `scripts/test-startrader-economy.mjs`, `scripts/test-startrader-world.mjs` |
| D | law, missions, dialogue | `scripts/test-startrader-law.mjs`, `scripts/test-startrader-missions.mjs` |
| E | flight simulation | `scripts/test-startrader-sim.mjs` |
| F1 | UI kit, base stylesheet, title and menu screens (`ui-kit.js`, `screens-title.js`, `screens-menus.js`) | `ui/css/desktop-app-startrader.css` |
| F2 | app shell, flow, hub, market (`app.js`, `flow.js`, `flow-space.js`, `screens-hub.js`, `screens-market.js`) | `ui/css/desktop-app-startrader-hub.css` |
| G1 | shipyard, outfitter, status (`screens-shipyard.js`, `screens-outfitter.js`, `screens-status.js`) | `ui/css/desktop-app-startrader-screens.css` |
| G2 | cantina, admin, comm overlay, endings (`screens-cantina.js`, `screens-admin.js`, `screens-comm.js`, `screens-end.js`) | `ui/css/desktop-app-startrader-talk.css` |
| H | star map | `ui/css/desktop-app-startrader-map.css` |
| I | art runtime and art build | `scripts/build_startrader_art.py`, `scripts/test-startrader-art.mjs` |
| J | input, HUD, tactical view | `ui/css/desktop-app-startrader-flight.css` |
| K1 | 3D view core (`models.js`, `view3d.js`, `view3d-cameras.js`, `view3d-ships.js`, `ship-viewer.js`) | `scripts/test-startrader-view3d.mjs` (static checks) |
| K2 | 3D view parts (`view3d-sky.js`, `view3d-planets.js`, `view3d-fx.js`, `view3d-fx-particles.js`, `view3d-post.js`, `view3d-hyper.js`) | |
| L | audio and Strudel route | `ui/js/desktop/apps/startrader/strudel-player.js`, `internal/server/startrader_strudel.go`, `internal/server/startrader_strudel_test.go`, route registration, `scripts/build-strudel-vendor.mjs` source list, `scripts/test-startrader-music.mjs` |
| M | registration, harness, guards, i18n tooling, docs | `internal/desktop/types.go`, `ui/js/desktop/core/{module-loader,menus-and-routing,desktop-foundation,window-shell-runtime,session-runtime}.js`, generated `ui/js/desktop/bundles/main.bundle.js`, `ui/img/desktop-icons/startrader.svg`, `ui/desktop_app_materials_test.go`, `ui/desktop_startrader_test.go`, `ui/desktop_startrader_browser_test.go`, `scripts/startrader-dev-server.mjs`, `ui/testdata/startrader-harness.html`, `scripts/startrader-i18n.mjs`, `scripts/test-startrader-assets.mjs`, `ui/lang/startrader/*.json`, `ui/lang/desktop/*.json` (one key), docs and guides |

Each WP also owns its English text fragment `assets/startrader/i18n/en/<wp>.json` (lower case: `a.json` … `e.json`,
`f1.json`, `f2.json`, `g1.json`, `g2.json`, `h.json`, `i.json`, `j.json`, `k1.json`, `k2.json`, `l.json`, `m.json`).
Parts F, G+H, I+J, K and L+M below each describe more than one work package; the split is the one in this table.

Files that the parts add and who owns them: B `galaxy-layout.js`, `galaxy-attrs.js`; C `economy-trade.js`,
`player-services.js`, `save-clamp.js`; D `missions-gen.js`, `missions-spawn.js`, `dialogue-data-port.js`,
`dialogue-vars.js`; E `sim-flight.js`, `sim-weapons-hit.js`, `sim-ai-roles.js`; F1 `ui-kit-text.js`,
`ui-kit-icons.js`; F2 `scripts/test-startrader-ui.mjs`; G1 `screens-shared.js`,
`scripts/test-startrader-screens.mjs`; H `course.js`, `map-math.js`, `map-view-system.js`,
`scripts/test-startrader-map.mjs`; I `planet-pixels.js` (core); J `view2d-fx.js`,
`scripts/test-startrader-flight.mjs`; K2 `view3d-fx-shaders.js`; L `sfx-recipes.js` and the regenerated
`ui/js/vendor/strudel/{sources.zip, manifest.json, LICENSES.md}`; M one script line in `package.json`. A suite that
covers files of a second work package (for example `test-startrader-ui.mjs` for F1's kit) reports files that are not
on disk yet as pending instead of failing while it is called with `--allow-missing`.
The Blender kit, the GLBs, the ship sprites and their manifests are built by the coordinator (0.9).

## 0.6 Static catalogues (WP-A)

```js
// ST.goods
Commodity = { id, cat, base, vol, techMin, legal, prod, cons, icon }
//  cat: 'basics'|'raw'|'refined'|'manufactured'|'luxury'|'hightech'|'restricted'|'illegal'
//  base: credits per unit; vol: 0..1 volatility; techMin: 0..9 minimum tech to PRODUCE
//  legal: 'legal'|'restricted'|'illegal'
//  prod / cons: { [economy]: weight 0..3 } production and consumption by dockable economy
//  icon: [sheetId, frameIndex] into the art atlas ('goods-1'..'goods-6', frames 0..5)
ST.goods = { LIST: Commodity[36], BY_ID, CATEGORIES: string[], get(id), nameKey(id), descKey(id) };

// ST.hulls
Hull = { id, role, size, price, techMin, hp, shield, energy, speed, accel, turn, cargo, hidden, fuel, fuelRate,
         range, slots: { primary, secondary, turret, utility }, mass, radius, repMin, npcRoles: string[] }
//  size: 1 small … 4 capital; radius: collision radius in world units; repMin: faction reputation needed to buy
//  (0 = anyone); npcRoles: which sim roles fly it ('trader','police','pirate','navy','hunter','civ')
ST.hulls = { LIST: Hull[14], BY_ID, get(id), nameKey(id), descKey(id) };

// ST.equipment
Item = { id, slot, tier, price, techMin, mass, icon, stats, weapon }
//  slot: 'primary'|'secondary'|'turret'|'utility'; stats: additive/multiplicative modifiers read by ST.ships.stats
//  weapon (primary/secondary/turret only): { kind:'bolt'|'beam'|'missile'|'mine', dmg, ion, rate, speed, range,
//           energy, arc, ammo, ammoPrice, homing, color }
ST.equipment = { LIST: Item[], BY_ID, get(id), nameKey(id), descKey(id) };

// ST.species
Species = { id, nameKey, portraitRoles: { [role]: charId[] }, voice: { pitch, rate } }
ST.species = { LIST: Species[10], BY_ID, TEMPERS: string[6], ROLES: string[],
               CHARACTERS: { [charId]: { species, role } } };
//  roles: 'merchant','pirate','police','navy','bartender','shipwright','official','giver'
```

The 14 hull ids, 36 commodity ids, the equipment ids and the 40 character ids are listed in Part A.

## 0.7 Universe shapes (WP-B)

```js
Universe  = { seed, key, galaxies: GalaxyStub[64] }
GalaxyStub = { g, name, shape, mx, my, size, palette: { a, b, c, sky }, techBias, dangerBias, links: g[] }
Galaxy    = { g, name, shape, palette, systems: System[], lanes: [s, s][], gates: { s, toG, toS }[],
              factions: Faction[], clans: Faction[], owner0: number[] }   // owner0[s] = major index or −1
System    = { id, g, s, name, x, y, star: { cls, color, radius, binary }, bodies: Body[], belt: { r0, r1 } | null,
              security0, traffic0, gate: boolean }
Body      = { id, i, name, kind, orbit, angle, radius, seed, parent, rings, dock: Dockable | null }
//  kind: 'terran','ocean','desert','jungle','ice','tundra','lava','barren','toxic','gasgiant','city',
//        'station','asteroid'   (the last two exist only as dockables)
Dockable  = { id, systemId, name, kind, tech, government, economy, pop, clan,
              services: { shipyard, outfitter, cantina, admin, blackMarket }, specialties: Specialty[] }
Specialty = { commodity, localName, bonus }
Faction   = { key, g, index, kind: 'major'|'clan', name, short, archetype, ethos: { law, war, open },
              colors: { a, b, glow }, emblem, capital }
DiploState = { g, epoch, relations: number[][], owners: number[], wars: { a, b, since, exhaustion }[],
               lastNewsId }
```

`Galaxy` objects are generated values (cached outside state). `DiploState` is state (in `world.diplo[g]`).

## 0.8 World, player and sim shapes

```js
World = {
  v, seed, day,
  player: Player,
  loc: { g, s, dock: bodyId | null, pos: { x, y, heading } | null },
  diplo: { [g]: DiploState },
  markets: { [dockId]: { day, stock: { [commodityId]: number } } },      // touched markets only
  merchants: { [dockId]: { mood, day, haggled: { [commodityId]: -1|0|1 } } },
  known: { [g]: { visited: s[], prices: { [dockId]: { day, buy: {…}, sell: {…} } } } },
  missions: { active: Mission[], boards: { [dockId]: { day, offers: Mission[] } }, done: number },
  events: ActiveEvent[],            // economic events currently known to the simulation of the player's galaxy
  news: NewsItem[],                 // newest first, max 60
  log: LogEntry[],                  // newest first, max 120
  flags: { [name]: number | string | boolean },
  settings: { difficulty: 'easy'|'normal'|'hard' }
}
Player = {
  name, scenario, credits, debt, insurance,
  ship: ShipState,
  cargo: { [commodityId]: { qty, cost, hot } },      // cost = total purchase cost of qty; hot = stolen units
  rep: { [factionKey]: number },                     // −100..100
  legal: { [factionKey]: { fine, bounty, crimes } },
  marque: { [factionKey]: { vs, until } },
  stats: { profit, trades, jumps, kills, piracy, bounties, missions, days, distance },
  passes: { gate: boolean }
}
ShipState = { hull, name, livery: { a, b, glow } | null, hp, fuel,
              fit: { primary: (itemId|null)[], secondary: (itemId|null)[], turret: (itemId|null)[],
                     utility: (itemId|null)[] },
              ammo: { [itemId]: number } }
NewsItem  = { id, day, g, kind, text: TextRef, art }       // art: event illustration id or null
LogEntry  = { day, text: TextRef }
TextRef   = { key, params }
Mission   = { id, type, giver: NpcRef, from: dockId, to: dockId | null, targetSystem, cargo, qty, reward,
              deadline, faction, state, progress, data }
NpcRef    = { seed, role, name, species, char, temper }

Sim = {
  g, s, t, tick, rng, speed,                  // speed: 1 | 4 (time warp)
  bodies: SimBody[], ents: Ent[], shots: Shot[], pods: Pod[],
  playerId, nextId, target: entId | 0, nav: { kind: 'body'|'jump'|null, id, x, y },
  cruise, autopilot, jump: { charge, toS } | null, hail: Hail | null, events: SimEvent[],
  traffic: { timer, counts }, alert: 0..1
}
SimBody = { id, kind, x, y, r, land, dock: boolean }
Ent = { id, role, hull, faction, name, npc: NpcRef | null, livery, x, y, vx, vy, heading,
        hp, maxHp, shield, maxShield, energy, maxEnergy, stats, mounts: Mount[], cargo, credits,
        ai: { state, target, timer, home, dest, data }, stance, disabled, cloaked, bounty, flags }
//  role: 'player'|'trader'|'police'|'pirate'|'navy'|'hunter'|'civ'; stance toward the player:
//  'hostile'|'neutral'|'friendly'
Mount = { slot, item, cool, ammo, hp: [x, y] }            // hp: hardpoint offset in hull space
Shot  = { id, kind, owner, faction, x, y, vx, vy, heading, life, dmg, ion, target, r, color }
Pod   = { id, x, y, vx, vy, commodity, qty, hot, life }
Hail  = { from: entId, kind, state, data }                // kind: 'pirate','police','trader','distress',
                                                          // 'hunter','navy','player'
SimEvent = { type, … }   // 'fire','hit','shield','explode','spawn','despawn','jumpin','jumpout','dock','launch',
                         // 'pod','scoop','hail','crime','kill','msg','alarm','charge','cruise'
Input = { thrust, turn, fire, fire2, aimX, aimY, aim: boolean }   // thrust −1..1, turn −1..1 (positive = left)
```

## 0.9 Models and ship pictures (built by the coordinator, consumed by I, J, K, G)

Every ship is reconstructed from one painted design sheet (top, side, front and rear view). The 3D model carries
those paintings as its texture; the 2D pictures are the same paintings. 2D and 3D therefore show the same ship.

- `ui/3d/startrader/v1/manifest.json`:

  ```json
  { "version": 1, "blender": "5.2.2", "generator": "assets/startrader/build_ships.py", "units": "metres",
    "forward": "+Z", "up": "+Y",
    "files": [ { "name": "ship-sparrow.glb", "bytes": 0, "sha256": "", "triangles": 0, "kind": "ship" } ],
    "ships": { "sparrow": {
        "file": "ship-sparrow.glb", "mask": "ship-sparrow-mask.webp", "texture": 1024,
        "length": 12.0, "width": 8.9, "height": 9.0,
        "paints": [ { "hsv": [0.07, 0.82, 0.90], "rgb": "#e6792a" } ],
        "engines": [[x, y, z, radius]],
        "hardpoints": { "primary": [[x, y, z]], "secondary": [], "turret": [] },
        "sprites": { "top":  { "file": "sparrow-top.webp",  "mask": "sparrow-top-mask.webp",  "w": 0, "h": 0,
                               "mpp": 0.02 },
                     "side": { "file": "sparrow-side.webp", "mask": "sparrow-side-mask.webp", "w": 0, "h": 0,
                               "mpp": 0.02 },
                     "hero": { "file": "sparrow-hero.webp", "mask": "sparrow-hero-mask.webp", "w": 0, "h": 0 } } } },
    "props": { "station-ring": { "file": "station-ring.glb", "radius": 110, "flat": true },
               "station-dock": { "file": "station-dock.glb", "radius": 130 },
               "station-haven": { "file": "station-haven.glb", "radius": 150 },
               "gate": { "file": "gate.glb", "radius": 160, "flat": true },
               "pod": { "file": "props.glb", "node": "pod" },
               "asteroids": { "file": "props.glb", "nodes": ["rock_0", "rock_1", "rock_2", "rock_3"] } } }
  ```

- **GLB**: forward +Z, up +Y, the ship's left is +X, origin in the middle of the bounds, one unit = one metre. One
  mesh with UVs and one material named `st_body` whose base colour texture is embedded (WebP, extension
  `EXT_texture_webp`). No vertex colours, no Draco, no meshopt. Empties `engine_<n>` mark the nozzles. Props follow
  the same rules; `flat: true` means the model lies in the XZ plane like a wheel on a table.
- **Sim to model**: a ship with sim heading `h` is rotated about +Y so that its +Z points along the sim direction
  (cos h, sin h), mapped to 3D as (x, 0, −y). Views scale each ship so that its model length equals
  `2 × hull.radius`.
- **Mask images** share the layout of the picture they belong to (`mask` of a ship = the GLB's UV layout; a sprite's
  mask = the sprite's pixels). Channels: R = paint zone A, G = paint zone B, B = glow (lamps, engine fire).
- **Livery rule, identical in 2D and 3D** (`ST.shipArt.recolour(pixels, mask, paints, livery)` is the single
  implementation; `ST.models` calls it to build a tinted canvas texture per hull and livery):

  ```text
  livery = null | { a: '#rrggbb', b: '#rrggbb', glow: '#rrggbb' }     // null = the painting as it is
  for zone Z in (A: mask.r with paints[0], B: mask.g with paints[1]), when the paint and the livery colour exist:
      P = paint.hsv, T = hsv(livery colour)
      dh = T.h − P.h;  ks = clamp(T.s / max(P.s, 0.05), 0, 3);  kv = clamp(T.v / max(P.v, 0.05), 0.35, 1.8)
      c' = rgb( fract(h + dh), clamp(s × ks, 0, 1), clamp(v × kv, 0, 1) )      // h, s, v of the pixel
      pixel = mix(pixel, c', mask of the zone)
  ```

  The default livery of a hull is `null` (the untouched painting). Faction ships, police, navy, pirates and the
  player's paint job pass colours. `glow` only colours the engine flares and lamps that the views add.
- **Engines and hardpoints** are in model space (metres). Views add additive engine flares at `engines`; the
  outfitter draws slot markers on the `top` sprite at the hardpoints (`px = w/2 − x/mpp`, `py = h/2 − z/mpp`: the
  `top` sprite shows the nose pointing up and spans the model's width and length; the `side` sprite shows the nose
  pointing left and spans length and height).
- Sprite files live in `ui/img/startrader/ships/`. `top` and `side` are the registered paintings; `hero` is a
  three-quarter painting of the same ship.
- Until the real pack exists, every consumer must work with a missing manifest or missing files: `ST.models`
  returns box stand-ins of the hull's catalogue size, `ST.shipArt` draws a generated silhouette. Nothing throws
  because art is absent; Node tests run without art.

## 0.10 Generated images (built by the coordinator, imported by WP-I's script)

Raw sheets come from Codex CLI. `scripts/build_startrader_art.py` (`--import <rawdir> <promptsdir>`, `--write`,
`--check`) writes `ui/img/startrader/*.webp`, `ui/img/startrader/atlas.json` and `provenance.json`, and
`assets/startrader/art/catalog.json` (prompts and source hashes). Sheet ids and grids:

| ids | grid | use |
| --- | --- | --- |
| `char-<charId>` (40) | 2×2: neutral, talk, pleased, annoyed | busts on transparent ground |
| `goods-1…6` | 3×2 | commodity icons |
| `equip-1…7` | 3×2 | equipment icons |
| `emblem-1…4` | 3×2 | neutral metal faction emblems, tinted at run time |
| `fx-explosion-a`, `fx-explosion-b` | 4×4 | explosion flipbooks |
| `fx-particles`, `fx-debris` | 3×3 | particle and debris sprites |
| `port-<kind>` (13) | 1×1 opaque 16:9 | hub backdrops, one per dockable kind |
| `room-<id>` (7) | 1×1 opaque | `cantina-core`, `cantina-frontier`, `cantina-pirate`, `shipyard-core`, `shipyard-frontier`, `outfitter`, `admin` |
| `event-<id>` (12) | 1×1 opaque | `distress, derelict, ambush, police, convoy, battle, anomaly, gate, festival, plague, war, peace` |
| `key-title`, `key-gameover`, `key-victory`, `map-galaxy`, `map-universe` | 1×1 opaque | key art and map grounds |
| `logo` | 1×1 transparent | title logo |

`atlas.json`: `{ "version": 1, "sheets": { "<id>": { "file", "w", "h", "cols", "rows", "cw", "ch", "kind",
"frames": [[sx, sy, sw, sh, ox, oy], …] } } }` (frame rects trimmed to content; `ox, oy` = offset of the trimmed rect
inside its cell). Opaque images have one frame covering the image. All sheets load lazily on first use.

## 0.11 Settings and storage

`localStorage` keys: `aurago.desktop.startrader.settings.v1`
(`{ music: 0..1, sfx: 0..1, muted, quality: 'auto'|'low'|'medium'|'high'|'ultra', view: '3d'|'2d', reducedMotion,
grain, controls: 'keys'|'mouse', lastSlot }`), `aurago.desktop.startrader.saves.v1` (slot index with summaries) and
`aurago.desktop.startrader.save.<slot>.v1` (`slot` = `auto`, `1`, `2`, `3`). `ST.save` never touches `localStorage`
itself: `flow.js` passes a storage object `{ get(key), set(key, value), remove(key) }`.

## 0.12 API index

Names below are fixed. Parts A–M add parameters, return shapes, semantics and invariants; they do not rename.
`seed` = universe seed string. Functions that take `world` may mutate it unless they are described as queries.

```text
ST.names      galaxy(rng) system(rng) body(rng, systemName, i) station(rng, systemName) faction(rng, archetype)
              clan(rng) person(rng, speciesId) ship(rng, role) specialty(rng, commodityId, placeName)
ST.galaxy     universe(seed) galaxy(seed, g) system(seed, g, s) dockables(system) dock(seed, dockId)
              body(seed, bodyId) parseId(id) systemsNear(galaxy, s, radius) clearCache()
ST.routes     distance(galaxy, a, b) check(galaxy, a, b, shipStats, fuel) neighbors(galaxy, s, shipStats)
              plan(galaxy, from, to, shipStats) gateOf(galaxy, s) gateFee(seed, g, toG) jumpDays(distance)
ST.factions   list(seed, g) get(seed, factionKey) livery(faction) emblem(faction)
ST.diplomacy  init(seed, g) advance(seed, state, toDay) relation(state, a, b) stance(state, a, b)
              ownerOf(state, s) ownerKey(seed, state, s) atWar(state, a, b) enemiesOf(state, a)
              security(seed, state, s) traffic(seed, state, s) nudge(state, a, b, delta) frontline(seed, state, s)
ST.ships      create(hullId, opts) stats(shipState) canFit(shipState, slot, index, itemId)
              fit(shipState, slot, index, itemId) value(shipState) repairCost(shipState) cargoUsed(player)
              cargoFree(player) defaultLivery(hullId)
ST.economy    market(world, dock) quote(world, dock, commodityId, qty, side) trade(world, dock, commodityId, qty, side)
              haggle(world, dock, commodityId) legality(world, dock, commodityId) remember(world, dock)
              bestKnown(world, commodityId, side) fuelPrice(world, dock) advance(world, fromDay, toDay)
ST.events     roll(world, fromDay, toDay) active(world, systemId) factor(world, dock, commodityId)
              pushNews(world, item) rumour(world, dock) onDiplomacy(world, newsItems)
ST.npc        merchant(seed, dock) make(rng, role, opts) forEnt(seed, g, s, ent) line(npc, situation, params)
              mood(world, dockId) setMood(world, dockId, delta)
ST.player     create(opts) addCredits(world, n, reason) addCargo(world, commodityId, qty, cost, hot)
              removeCargo(world, commodityId, qty) cargoQty(world, commodityId) addRep(world, factionKey, delta)
              rep(world, factionKey) ranks(world) netWorth(world) shipyardStock(world, dock)
              outfitterStock(world, dock) buyShip(world, dock, hullId) buyItem(world, dock, slot, index, itemId)
              sellItem(world, dock, slot, index) buyAmmo(world, dock, itemId, n) repair(world, dock)
              refuel(world, dock, units) paint(world, dock, livery) loan(world, amount) repay(world, amount)
              insure(world, dock) buyGatePass(world, dock) buyCharter(world, dock) log(world, textRef)
ST.law        status(world, factionKey) crime(world, factionKey, type, opts) payFine(world, factionKey)
              bribe(world, dock) forge(world, dock) canDock(world, dock) contraband(world, factionKey, government)
              scan(world, factionKey, government, rng) decay(world, days) hasMarque(world, factionKey, victimKey)
              buyMarque(world, dock, vsKey) claimBounties(world, dock) addBountyClaim(world, factionKey, amount)
ST.missions   board(world, dock) accept(world, dock, missionId) abandon(world, missionId) tick(world)
              onEvent(world, event) active(world) describe(world, mission) spawnFor(world, sim)
ST.dialogue   open(world, sim, hail) choose(world, sim, convo, choiceId) portTalk(world, dock, role, topic)
ST.sim        create(world, opts) step(sim, world, input) drain(sim) player(sim) ent(sim, id) contacts(sim)
              setTarget(sim, id) cycleTarget(sim, mode) setNav(sim, nav) toggleCruise(sim) setAutopilot(sim, on)
              setSpeed(sim, speed) canJump(sim, world) requestJump(sim, world, toS) requestDock(sim, world)
              hail(sim, world) board(sim, world) spawn(sim, world, spec) massLocked(sim)
ST.simHails   apply(sim, world, outcome)
ST.world      create(opts) galaxy(world) system(world) dock(world) diplo(world) advance(world, days)
              launch(world) land(world, sim, dockId) jump(world, sim, toS) gateJump(world, sim) enter(world)
              death(world, sim) summary(world)
ST.save       export(world) import(text) slots(storage) write(storage, slot, world) read(storage, slot)
              remove(storage, slot)
ST.art        load(signal) ready() sheet(id) frame(sheetId, index) draw(ctx, sheetId, index, x, y, w, h, opts)
              image(id) url(id) onChange(fn) dispose()
ST.portraits  create(opts) draw(ctx, charId, mood, x, y, h)
ST.planetArt  texture(body, size) sphere(ctx, body, x, y, r, opts) thumb(body, px) starColor(cls)
ST.shipArt    sprite(hullId, view, livery) draw(ctx, hullId, view, livery, x, y, opts) info(hullId, view)
              onChange(fn)
ST.sfx        create(settings)            → { unlock, play, loop, setVolume, setMuted, suspend, resume, dispose }
ST.musicTracks SITUATIONS paramsFor(seed, g, archetype) build(situation, params)
ST.music      create(opts)                → { setSituation, setVolume, setMuted, suspend, resume, state, dispose }
ST.kit        el(tag, props, children) create(ctx) and the widgets and formatters listed in Part F
ST.input      create(opts)                → { read, on, setMode, dispose }
ST.hud        create(ctx)                 → { root, update, message, dispose }
ST.view2d     create(opts)                → View
ST.view3d     create(opts)                → View | null (null = no usable WebGL)
              View = { kind, canvas, setSystem, render, resize, setQuality, hyper, camera, pick, stats, dispose }
ST.models     manifest() load(signal) ship(hullId) prop(id) standIn(hullId) acquire() release() stats()
ST.shipViewer create(opts)                → { set, resize, dispose }
ST.mapView    create(opts)                → { setMode, setOverlay, setRoute, focus, render, resize, dispose }
ST.screens    <name>.create(ctx)          → Screen = { root, show(params), hide(), refresh(), dispose() }
ST.flow       create(appCtx)              → { start, goto, state, actions, dispose }
```

## 0.13 Verification

Every WP runs its own Node suite and `node --check` on each of its files. The coordinator runs all suites, the Go
guards (`go test ./ui -run '(?i)startrader'`, `go test ./internal/server -run '(?i)startrader'`,
`go test ./internal/desktop/...`), `npm run check:ui` and one gated browser smoke per wave.

## Part A — Foundation and catalogues (WP-A)

WP-A owns the namespace, the shared helpers, seeded randomness, name generators, the four static catalogues and the Node test kit. Every catalogue entry is frozen after load (`Object.freeze`, deep). Other modules read the catalogues and never change them. All A modules are *core*: they have no DOM access, no timers, no `Math.random` and no `Date.now`.

Abbreviations for economies in the tables below. The code always uses the full ids.
AG `agri`, MI `mining`, IN `industrial`, RF `refinery`, HT `hightech`, TO `tourism`, ML `military`, RS `research`, TH `trade_hub`, FR `frontier`, PH `pirate_haven`.

### ST.util (core.js)

**Purpose.** Creates `window.StarTrader` and holds the version, app constants and the small math, colour and text helpers that every module shares.

**Public API**
```js
ST.VERSION = 1;                                   // save version
ST.APP_ID = 'startrader';                         // addition
ST.STORAGE_PREFIX = 'aurago.desktop.startrader.'; // addition
ST.util = {
  clamp(v, lo, hi) → number,
  lerp(a, b, t) → number,                 // t not clamped
  invLerp(a, b, v) → number,              // not clamped; a === b → 0
  smooth(t) → number,                     // t clamped 0..1, then t*t*(3-2t)
  dist(ax, ay, bx, by) → number,
  dist2(ax, ay, bx, by) → number,         // addition: squared distance
  angleTo(ax, ay, bx, by) → number,       // Math.atan2(by-ay, bx-ax)
  wrapAngle(a) → number,                  // (−π, π]
  angleDiff(a, b) → number,               // addition: wrapAngle(b − a)
  turnToward(a, target, maxStep) → number,
  round(v, digits = 0) → number,
  sum(arr, fn?) → number,                 // Σ fn(item, i), or Σ item when fn is missing
  byId(arr) → { [id]: item },             // plain object
  deepCopy(obj) → copy,                   // JSON round trip; undefined → undefined
  text(key, params?) → TextRef,           // { key, params: params || {} }
  hex(r, g, b) → '#rrggbb',
  rgb(hex) → [r, g, b],                   // 0..255
  mixHex(a, b, t) → '#rrggbb',
  shadeHex(hex, amount) → '#rrggbb'       // amount −1..1
};
```

**Rules**
1. `core.js` is first in the loader. It runs `const ST = root.StarTrader = root.StarTrader || {}` and must not overwrite keys that already exist on `ST` other than `util`, `VERSION`, `APP_ID` and `STORAGE_PREFIX`.
2. `wrapAngle(a)`: compute `r = a − 2π·floor((a + π) / 2π)`, then return `π` when `r === −π`, otherwise `r`. Non-finite input returns 0.
3. `turnToward(a, target, maxStep)` returns `wrapAngle(a + clamp(wrapAngle(target − a), −maxStep, maxStep))`. A negative `maxStep` is treated as 0.
4. `round(v, d)` returns `Math.round(v · 10^d) / 10^d`. `clamp` with `lo > hi` returns `lo`.
5. `byId` throws `Error('startrader: duplicate id <id>')` on a duplicate id. It is only meant for building catalogues at load time.
6. `hex` clamps each channel to 0..255, rounds it and writes lower case. `rgb` accepts `#rgb` and `#rrggbb` in any case. Anything else returns `[0, 0, 0]`.
7. `mixHex(a, b, t)` clamps t to 0..1 and mixes each channel with `round(lerp)` in sRGB. `shadeHex(h, x)` returns `mixHex(h, '#ffffff', x)` for x > 0 and `mixHex(h, '#000000', −x)` for x < 0.
8. `text(key, params)` never translates. The descriptor it returns is JSON-safe.
9. Every helper is pure and allocates nothing apart from its return value.

**Uses:** none.

### ST.rng (rng.js)

**Purpose.** Deterministic hashing and independent seeded generators. All simulation randomness comes from here.

**Public API**
```js
ST.rng = {
  hash32(str) → uint32,
  mix(a, b) → uint32,
  seedOf(seed, ...labels) → uint32,       // seed: string or uint32; labels: string | integer
  stream(seed, ...labels) → Rng,
  fromState(state) → Rng
};
// Rng (closure object, never stored in state)
Rng = {
  next() → number in [0, 1),
  int(n) → 0..n-1,                 // n < 1 → 0 (still consumes one draw)
  range(lo, hi) → float,           // lo + next()·(hi − lo)
  irange(lo, hi) → int,            // inclusive; lo + int(hi − lo + 1)
  chance(p) → boolean,             // next() < p
  pick(arr) → item | undefined,    // empty array → undefined (no draw consumed)
  weighted(arr, weightFn) → item | undefined,
  shuffle(arr) → new array,        // Fisher–Yates
  sample(arr, n) → new array,      // addition: n distinct items, order as drawn
  gauss() → number,                // ~N(0, 1)
  state() → uint32
};
```

**Rules**
1. `hash32` is xmur3 finalised once:
   `h = 1779033703 ^ len; for each char: h = imul(h ^ code, 3432918353); h = (h << 13) | (h >>> 19);`
   then `h = imul(h ^ (h >>> 16), 2246822507); h = imul(h ^ (h >>> 13), 3266489909); return (h ^ (h >>> 16)) >>> 0`.
   Non-strings go through `String(x)` first.
2. `mix(a, b)`: `h = imul((a ^ 0x9e3779b9) >>> 0, 0x85ebca6b) ^ (b >>> 0); h = imul(h ^ (h >>> 16), 0x7feb352d); h = imul(h ^ (h >>> 15), 0x846ca68b); return (h ^ (h >>> 16)) >>> 0`.
3. `seedOf(seed, ...labels)`:
   - Start with `s = typeof seed === 'number' ? seed >>> 0 : hash32(String(seed))`.
   - For each label: `s = mix(s, typeof l === 'number' ? (Math.floor(l) >>> 0) : hash32(String(l)))`.
   - The integer `3` and the string `'3'` deliberately give different seeds.
4. `stream(seed, ...labels)` is `fromState(seedOf(seed, ...labels))`.
5. `next()` is mulberry32 on one uint32 state:
   `st = (st + 0x6D2B79F5) >>> 0; t = st; t = imul(t ^ (t >>> 15), t | 1); t ^= t + imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296`.
6. `state()` returns the current `st`. `fromState(r.state())` continues exactly the same sequence. This is how `sim.rng` is persisted: one uint32, read and written every step.
7. Draw counts are part of the contract, because other parts replay sequences:

   | method | draws |
   | --- | --- |
   | `next`, `int`, `range`, `irange`, `chance`, `pick` (non-empty), `weighted` (non-empty) | 1 |
   | `gauss` | 2 (Box–Muller, `u1 = 1 − next()`, `u2 = next()`, returns `sqrt(−2 ln u1)·cos(2π u2)`, no cached spare) |
   | `shuffle(arr)` | `max(0, arr.length − 1)` |
   | `sample(arr, n)` | `min(n, arr.length)` (partial Fisher–Yates on a copy) |

8. `weighted(arr, fn)`:
   - Weights are `max(0, fn(item, i))`, and non-finite weights count as 0.
   - If the total is 0 the item is chosen uniformly with the same single draw.
   - Otherwise one draw `x = next()·total` is taken and the first cumulative weight greater than `x` wins.
9. `seed` arguments across the whole game are either the universe seed string or a uint32 that came from `seedOf`. Labels are short lowercase strings (`'galaxy'`, `'market'`) or integers (`g`, `s`, day).

**Uses:** none.

### ST.names (names.js)

**Purpose.** Syllable-table generators for every proper name: galaxies, systems, bodies, stations, factions, clans, people, ships and regional specialties. Names are never translated.

**Public API**
```js
ST.names = {
  galaxy(rng) → string,
  system(rng) → string,
  body(rng, systemName, i) → string,            // i = body index 0..8
  station(rng, systemName) → string,
  faction(rng, archetype) → { name, short, root },
  clan(rng) → { name, short, root },
  person(rng, speciesId) → string,
  ship(rng, role) → string,                     // role: 'trader'|'police'|'pirate'|'navy'|'hunter'|'civ'|'player'
  specialty(rng, commodityId, placeName) → string,
  unique(fn, used, maxTries = 8) → string,      // addition
  roman(n) → string,                            // addition: 1..3999, else String(n)
  root(rng, culture?) → string,                 // addition: one coined word (default culture 'stellar')
  CULTURES: string[],                           // addition: 'stellar' + the 10 species ids
  MAX: { galaxy: 14, system: 12, body: 16, station: 20, faction: 28, short: 4, clan: 24, person: 22,
         ship: 20, specialty: 24 }              // addition
};
```

**Rules**
1. Allowed characters are `/^[A-Za-z0-9' -]+$/`. No diacritics, no leading or trailing space, no double space, no `--` and no `''`. The first letter is upper case.
2. A coined word is `onset + mid{0..2} + end`. The number of mids is drawn with `weighted([0, 1, 2], [30, 50, 20])`. The word is lower-cased and then its first letter is upper-cased.
3. A candidate is rejected and re-drawn (up to 8 tries, after which the last candidate is truncated to MAX) when any of these holds:
   - it exceeds the MAX for its kind;
   - it contains the same letter three times in a row;
   - its letters-only lower-case form contains an entry of `BLOCK`.
   `BLOCK` is a frozen array in names.js of 24 English and German profanity and hate substrings (for example `shit`, `fuck`, `nazi`, `arsch`, `kack`).
4. Syllable tables (frozen constants in names.js):

| culture | onsets | mids | ends |
| --- | --- | --- | --- |
| stellar | Al Ar Bel Cor Dra El Fen Gal Hel Ix Ka Lu Mir Nor Or Pol Quin Ry Sol Tau Ul Ve Xa Zan Ced Ty | a e i o u ae ia or an el is ar en ul | n r s x th ra on is ar us ia os ex um el ta |
| human (family) | Ash Bren Cal Dun Fair Grim Hart Kess Lind Mor Noll Penn Rook Stan Thorn Wey | (none) | ford wick ley mann ton ova ez sen berg well ard ski |
| saurid | Ss Th Kr Zh Ssa Ix Hss Var Tz | a i e aa ith | rak ss sh th zar kesh ix |
| aveni | Kee Ri Ta Lo Wi Pi Sha Ree Tu Vi | (hyphen-joined) | ow an ys ira el |
| chitari | Tk Kt Xk Tch Ck Zz Krr | i ix a e | tik trix zz kch rit |
| ossari | Ou Lia Ssa Mau Eo Nai Ula Ri | li ua ssa no ae ri | ssa oun ael ira uun ea |
| myrr | Mm Nn Rr Mo Ul Ny | orr uun ell umm ir | un um ell yr oss |
| vitrae | Il Qu Xi Sel Tir Vae Ys Cael | i ae y ith ar | th ren ine ys al ex |
| synth | letters `ABCDEGHJKLMNPRSTVXZ` | — | — |
| gorr | Gr Br Dr Kr Gor Bul Thok Mog | u o a um og | k g rk mok dar bok |
| pell (family) | Tumble Bramble Thistle Copper Moss Burrow Quick Nettle Hazel Puddle | — | by foot wick ton kin whistle |

   Given-name lists:
   - **human:** Ada Bram Cyra Dax Elin Faro Greta Hal Ines Jory Kael Lena Milo Nadia Oren Pia Quill Rosa Sven Tamsin Ulla Vik Wren Yara Zeke Amos Bea Cass Dov Esme
   - **pell:** Pip Tilly Nim Bix Wisp Tock Juno Fen Mags Rue Dot Kip
5. Person formats, by species:
   - **human:** `Given Family`.
   - **saurid:** `Aaa'bbb` (two coined parts joined by `'`), plus in 50 % a second coined word.
   - **aveni:** `Kee-ri` (two lowercase syllables, hyphen joined, first capitalised) plus a coined family name.
   - **chitari:** `Aa'bb-Cc`, where the suffix comes from `Va Ko Ti Ra Zu`.
   - **ossari:** one coined word of 3–4 syllables, at most 14 chars.
   - **myrr:** one coined word.
   - **vitrae:** two coined words.
   - **synth:** two letters + `-` + `irange(1, 99)`, plus in 60 % a space and a human given name (for example `KX-7 Mendel`).
   - **gorr:** a coined given name plus a coined family name ending in one of `o a u ash`.
   - **pell:** `Given Family`.
   - An unknown species id uses human.
6. `galaxy`: a stellar onset + 1–2 mids + an end from `a is on ar ea ix um`, 5–14 chars.
7. `system`:
   - 94 %: a stellar coined word, 3–12 chars.
   - 6 %: catalogue style, `Onset-NNN` with `irange(10, 999)`.
8. `body(rng, sys, i)`:
   - 70 %: `sys + ' ' + roman(i + 1)`.
   - 30 %: a 3-syllable stellar word.
   - Moons are named by WP-B as `parentName + ' ' + 'abcdefgh'[k]`.
9. `station(rng, sys)`:
   - 65 %: `sys + ' ' + noun`.
   - 20 %: `prefix + sys`.
   - 15 %: `root + ' ' + noun`.
   - Nouns: Station Ring Hub Port Anchorage Spire Depot Haven Wharf Dock.
   - Prefixes: `Port ` `Fort ` `Camp `.
   - If the result exceeds MAX the shorter `root` variant is used.
10. `faction(rng, arch)`:
    - Archetype words:

      | archetype | words |
      | --- | --- |
      | league | League Concord Compact |
      | empire | Empire Dominion Hegemony |
      | republic | Republic Commonwealth Federation |
      | technocracy | Technate Directorate Collegium |
      | theocracy | Covenant Ascendancy Synod |
      | syndicate | Syndicate Consortium Combine |
      | union | Union Cooperative Collective |
      | nomads | Flotilla Wanderers Caravan |
      | clans | Clans Kinship Houses |

    - Format: 60 % `Root Word`, 40 % `Word of Root`.
    - `short` is the first 3 letters of the root, upper case.
    - `root` is the coined stellar word.
11. `clan(rng)`:
    - 70 %: `The Adj Noun`. Adj is one of Red Black Iron Crimson Grey Hollow Silent Burning Broken Rust. Noun is one of Fang Talons Knives Reavers Brotherhood Wake Maw Hand Banner Jackals Crows Serpents.
    - 30 %: `Root Reavers|Raiders|Corsairs`.
    - `short` is the initials of Adj and Noun plus the first letter of the noun's second char, for example `RFA`, or the root's first 3 letters, upper case.
12. `ship(rng, role)`:

    | role | pattern | words |
    | --- | --- | --- |
    | trader | `Adj Noun` | Adj: Prosperous Lucky Steady Golden Patient Honest Distant Quiet Bright Faithful. Noun: Dawn Venture Horizon Fortune Promise Star Harvest Voyager Lantern Meridian |
    | pirate | `Adj Noun` | Adj: Black Red Grim Savage Rusty Howling Cruel Wicked. Noun: Maw Fang Razor Widow Jackal Viper Reaper Ghost |
    | police | `Word NN` (1–99) | Vigilant Sentinel Warden Resolute Justice Steadfast Guardian Arbiter |
    | navy | `Word` or `Word of Root` | Indomitable Valiant Thunder Defiance Retribution Sovereign Tempest Bulwark |
    | hunter | one name | Tracker, Long Shot, Nemesis, Hound, Lasso, Bounty, Patience, Iron Will |
    | civ / player | one name | Wanderer, Little Comet, Seabird, Daydream, Pilgrim, Kestrel, Breeze, Holiday |

13. `specialty(rng, id, place)`:
    - `root` is the first word of `place`, letters only, at most 10 chars.
    - For ids in `SPECIAL` the result is `root + ' ' + noun`. `SPECIAL` maps: spices: Fire, Saffron, Pepper; spirits: Brandy, Rum, Gin; art: Masters, Carvings, Glass; gems: Amber, Opal, Star Sapphire; exotic_fabrics: Silk, Velvet, Gauze; exotic_creatures: Songbirds, Glowmoths, Drakes; textiles: Weave, Tweed, Linen; protein: Prime Cuts, Smokefish, Cured Meat; grain: Gold, Wheat, Barley; crystals: Clearstone, Prisms, Geodes; dreamdust: Dust, Haze, Bloom; medicine: Tonic, Balm, Elixir.
    - For all other ids the result is `root + ' ' + Quality + ' ' + BASE_NOUN[id]`. Quality is one of Prime Select Reserve Royal Old Fine. `BASE_NOUN` is a 36-entry map of one English word per commodity, for example `ore: 'Ore'`, `fuel_cells: 'Cells'`.
    - Over 24 chars, Quality is dropped first. If it is still too long, root is cut to 8 chars.
14. `unique(fn, used, maxTries)`:
    - `used` is a caller-owned `Set` of lower-case names and lives outside state.
    - Call `fn()` up to `maxTries` times until a name is free.
    - If every try collides, append `' ' + roman(k)` for k = 2… to the last candidate. If that exceeds the name's MAX, the base is shortened first.
    - Add the result to `used` and return it.
    - WP-B must use it for: galaxy names per universe; system names per galaxy; faction `name` and `short` per galaxy (shorts in their own Set); station names per system.
15. Determinism: each function reads only from `rng`, so equal rng states give equal names. No module state is kept.

**Uses:** none.

### ST.goods (data-goods.js)

**Purpose.** The commodity catalogue: base prices, volatility, legality, production and consumption weights per economy, and icon positions.

**Public API**
```js
ST.goods = {
  LIST: Commodity[36],            // order = icon order: LIST[i].icon = ['goods-' + (1 + floor(i/6)), i % 6]
  BY_ID: { [id]: Commodity },
  CATEGORIES: ['basics','raw','refined','manufactured','luxury','hightech','restricted','illegal'],
  ECONOMIES: ['agri','mining','industrial','refinery','hightech','tourism','military','research',
              'trade_hub','frontier','pirate_haven'],                         // addition
  get(id) → Commodity | null,
  nameKey(id) → 'startrader.goods.<id>.name',
  descKey(id) → 'startrader.goods.<id>.desc',
  catKey(cat) → 'startrader.goods.cat.<cat>',                               // addition
  econKey(economy) → 'startrader.economy.<economy>',                        // addition
  bias(id, economy) → integer −3..3,                                        // addition: cons − prod
  byCategory(cat) → Commodity[]                                             // addition, LIST order
};
// Commodity = { id, cat, base, vol, techMin, legal, prod, cons, icon }   (Part 0.6, unchanged)
```

**Rules**
1. The catalogue below is exact. `prod` and `cons` are stored as objects of full economy ids with integer weights 1..3, and absent economies are 0.

| # | id | cat | base | vol | techMin | legal | prod | cons |
| --- | --- | --- | ---: | ---: | ---: | --- | --- | --- |
| 0 | water | basics | 8 | 0.10 | 0 | legal | AG2 MI1 FR1 | IN1 RF2 TO2 ML1 RS1 PH1 |
| 1 | grain | basics | 14 | 0.15 | 0 | legal | AG3 FR1 | MI2 IN2 RF1 HT1 ML2 TH1 PH1 |
| 2 | protein | basics | 22 | 0.15 | 1 | legal | AG2 | MI2 IN1 HT1 TO1 ML2 RS1 PH2 |
| 3 | textiles | basics | 38 | 0.15 | 1 | legal | AG1 IN2 | MI1 TO1 ML1 TH1 FR2 PH1 |
| 4 | ore | raw | 30 | 0.15 | 0 | legal | MI3 FR2 | IN2 RF3 ML1 |
| 5 | rare_metals | raw | 260 | 0.30 | 2 | legal | MI2 FR1 | RF1 HT3 ML1 RS2 |
| 6 | crystals | raw | 180 | 0.30 | 1 | legal | MI2 FR2 | RF1 HT2 RS3 |
| 7 | fuel_gas | raw | 45 | 0.20 | 1 | legal | MI2 FR1 | IN1 RF2 ML1 TH1 |
| 8 | biomass | raw | 18 | 0.15 | 0 | legal | AG2 FR2 | IN1 RF2 RS1 |
| 9 | alloys | refined | 120 | 0.20 | 3 | legal | RF3 | IN2 HT1 ML3 TH1 FR1 |
| 10 | fuel_cells | refined | 150 | 0.25 | 4 | legal | RF3 HT1 | MI1 TO1 ML2 TH2 FR2 PH2 |
| 11 | chemicals | refined | 95 | 0.20 | 3 | legal | RF3 | AG2 IN2 HT1 RS1 |
| 12 | polymers | refined | 70 | 0.20 | 3 | legal | RF2 TH1 | AG1 IN2 HT2 TO1 |
| 13 | machinery | manufactured | 420 | 0.20 | 4 | legal | IN3 | AG2 MI3 RF2 FR2 |
| 14 | tools | manufactured | 160 | 0.15 | 2 | legal | IN2 | AG2 MI2 FR3 PH1 |
| 15 | electronics | manufactured | 380 | 0.25 | 5 | legal | IN1 HT3 | AG1 MI1 TO1 ML2 TH2 |
| 16 | robots | manufactured | 1400 | 0.30 | 6 | legal | IN1 HT2 | AG1 MI2 RF1 ML1 FR1 |
| 17 | medicine | manufactured | 520 | 0.35 | 5 | legal | HT2 RS2 | AG1 MI2 TO1 ML2 FR3 PH2 |
| 18 | consumer_goods | manufactured | 210 | 0.20 | 4 | legal | IN3 TH1 | AG2 MI2 RF1 TO2 ML1 FR1 PH1 |
| 19 | ship_parts | manufactured | 650 | 0.25 | 5 | legal | IN2 HT1 ML1 | MI1 TH3 FR1 PH2 |
| 20 | spices | luxury | 340 | 0.40 | 0 | legal | AG2 FR1 | IN1 HT1 TO3 TH1 |
| 21 | spirits | luxury | 280 | 0.30 | 1 | legal | AG2 TO1 | MI2 IN1 ML2 FR1 PH3 |
| 22 | art | luxury | 2400 | 0.55 | 2 | legal | AG1 TO2 FR1 | IN1 HT2 RS1 TH2 |
| 23 | gems | luxury | 1800 | 0.45 | 1 | legal | MI2 FR2 | HT1 TO3 TH2 |
| 24 | exotic_fabrics | luxury | 900 | 0.40 | 3 | legal | AG2 FR1 | HT2 TO2 TH1 |
| 25 | exotic_creatures | luxury | 3200 | 0.55 | 0 | legal | AG1 FR3 | HT1 TO3 RS2 |
| 26 | ai_cores | hightech | 5200 | 0.40 | 8 | legal | HT3 RS1 | MI1 IN2 ML2 TH1 |
| 27 | quantum_chips | hightech | 3800 | 0.45 | 8 | legal | HT2 RS3 | IN2 ML2 TH1 |
| 28 | antimatter | hightech | 9000 | 0.50 | 9 | legal | RF1 RS2 | HT1 ML3 TH1 |
| 29 | nanites | hightech | 6400 | 0.45 | 9 | legal | HT2 RS2 | AG1 MI1 ML2 TH1 FR1 |
| 30 | small_arms | restricted | 480 | 0.40 | 3 | restricted | IN2 ML1 | MI1 FR3 PH3 |
| 31 | munitions | restricted | 260 | 0.40 | 3 | restricted | IN2 RF1 | ML3 FR2 PH2 |
| 32 | combat_drones | restricted | 2600 | 0.45 | 6 | restricted | IN1 HT2 | ML3 FR1 PH2 |
| 33 | dreamdust | illegal | 1600 | 0.65 | 2 | illegal | AG1 PH3 | MI2 IN1 TO3 TH1 |
| 34 | stolen_data | illegal | 1200 | 0.60 | 6 | illegal | PH3 | HT2 RS1 TH1 |
| 35 | forbidden_relics | illegal | 4800 | 0.70 | 0 | illegal | FR2 PH2 | HT1 TO2 RS3 |

2. Invariants, all tested:
   - For every commodity, `prod` and `cons` are both non-empty and share no economy.
   - Every economy produces at least one commodity that some other economy consumes with weight ≥ 2.
   - Every economy consumes at least 3 commodities with weight ≥ 2.
   - `legal` is `'restricted'` exactly for category restricted, and `'illegal'` exactly for category illegal.
   - `water` has the lowest base and `antimatter` the highest.
3. Meaning, binding for WP-C:
   - `techMin` gates **production** only. A dockable with `tech < techMin` treats `prod` as 0 for that commodity, while consumption still applies.
   - `vol` scales WP-C's daily noise and the size of event swings.
   - `bias(id, e)` is the sign and size of local demand.
   - Design intent for WP-C's equilibrium: a strong producer (bias −3) quotes about 0.65 × base and a strong consumer (bias +3) about 1.40 × base, before tech, event and spread factors. That gives producer→consumer margins of roughly 50–110 %.
4. `get` and `bias` with an unknown id return `null` and `0`. `LIST` order is the canonical commodity order for every UI list, save and test.

**Uses:** none.

### ST.hulls (data-hulls.js)

**Purpose.** The 14 hulls with every field of the Hull shape, the default fitting, the default livery, the sale rules and the shared flight constants.

**Public API**
```js
ST.hulls = {
  LIST: Hull[14], BY_ID,
  get(id) → Hull | null,
  nameKey(id) → 'startrader.hull.<id>.name',
  descKey(id) → 'startrader.hull.<id>.desc',
  roleKey(id) → 'startrader.hull.<id>.role',              // addition
  listPrice(id) → integer,                                // addition: price + Σ price of fit0 items
  RULES                                                   // addition, see rule 4
};
// Hull = Part 0.6 fields + additions:
//   fit0:   { primary: (itemId|null)[], secondary: [...], turret: [...], utility: [...] }  arrays sized to slots
//   livery: { a, b, glow }        default colours (also used when the model manifest is absent)
//   sale:   'any' | 'shady' | 'faction'
//   yardTier: 1..3                minimum shipyard tier that lists the hull
```

**Rules**
1. Identity and trade:

| id | role | size | price | techMin | yardTier | sale | repMin | npcRoles | cargo | hidden |
| --- | --- | ---: | ---: | ---: | ---: | --- | ---: | --- | ---: | ---: |
| sparrow | starter | 1 | 1 500 | 0 | 1 | any | 0 | civ, trader | 10 | 0 |
| mule | freighter | 2 | 14 000 | 1 | 1 | any | 0 | trader, civ | 28 | 0 |
| drifter | smuggler | 1 | 38 000 | 3 | 1 | any | 0 | trader, pirate, hunter | 18 | 6 |
| packhorse | freighter | 2 | 72 000 | 2 | 2 | any | 0 | trader | 55 | 0 |
| caravel | armed_merchant | 2 | 160 000 | 4 | 2 | any | 0 | trader, hunter | 45 | 0 |
| leviathan | bulk | 3 | 640 000 | 5 | 3 | any | 0 | trader | 130 | 0 |
| argosy | flagship | 3 | 4 500 000 | 7 | 3 | any | 0 | trader | 220 | 0 |
| stiletto | yacht | 1 | 260 000 | 6 | 2 | any | 0 | civ, hunter | 16 | 0 |
| wasp | fighter | 1 | 26 000 | 2 | 1 | any | 0 | hunter, pirate | 4 | 0 |
| corsair | raider | 1 | 58 000 | 3 | 1 | shady | 0 | pirate, hunter | 14 | 0 |
| marauder | frigate | 2 | 420 000 | 5 | 3 | shady | 0 | pirate | 36 | 0 |
| lancer | interceptor | 1 | 120 000 | 5 | 2 | faction | 40 | police | 6 | 0 |
| warden | corvette | 2 | 520 000 | 6 | 3 | faction | 60 | police, navy | 20 | 0 |
| bastion | cruiser | 4 | 9 000 000 | 8 | 3 | faction | 85 | navy | 40 | 0 |

2. Flight and combat. Units: hp and shield in points; energy in points; speed in units/s; accel in units/s²; turn in rad/s; fuel in tonnes; fuelRate in tonnes per galaxy unit; range in galaxy units; mass in tonnes; radius in sim units.

| id | hp | shield | energy | speed | accel | turn | fuel | fuelRate | range | P | S | T | U | mass | radius |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| sparrow | 80 | 40 | 80 | 170 | 120 | 2.6 | 14 | 0.10 | 70 | 1 | 0 | 0 | 2 | 18 | 9 |
| mule | 160 | 60 | 90 | 130 | 70 | 1.8 | 22 | 0.13 | 65 | 1 | 1 | 0 | 3 | 46 | 14 |
| drifter | 120 | 80 | 120 | 230 | 160 | 2.8 | 20 | 0.09 | 90 | 2 | 0 | 0 | 3 | 30 | 13 |
| packhorse | 260 | 100 | 120 | 115 | 55 | 1.4 | 30 | 0.15 | 70 | 1 | 1 | 1 | 4 | 90 | 22 |
| caravel | 340 | 180 | 200 | 145 | 80 | 1.7 | 34 | 0.14 | 85 | 3 | 1 | 1 | 4 | 85 | 20 |
| leviathan | 700 | 260 | 220 | 95 | 35 | 0.9 | 50 | 0.22 | 60 | 1 | 1 | 2 | 5 | 260 | 42 |
| argosy | 1200 | 600 | 420 | 120 | 50 | 1.0 | 80 | 0.25 | 80 | 2 | 2 | 3 | 7 | 380 | 50 |
| stiletto | 150 | 160 | 220 | 260 | 190 | 2.9 | 40 | 0.08 | 140 | 2 | 0 | 0 | 4 | 32 | 16 |
| wasp | 110 | 70 | 140 | 240 | 200 | 3.4 | 12 | 0.10 | 60 | 2 | 1 | 0 | 2 | 20 | 9 |
| corsair | 180 | 110 | 160 | 225 | 165 | 3.0 | 20 | 0.11 | 85 | 2 | 1 | 0 | 2 | 34 | 15 |
| marauder | 520 | 260 | 260 | 160 | 90 | 1.9 | 36 | 0.15 | 75 | 3 | 2 | 1 | 4 | 120 | 28 |
| lancer | 170 | 150 | 200 | 250 | 200 | 3.2 | 18 | 0.10 | 80 | 2 | 1 | 0 | 2 | 28 | 11 |
| warden | 480 | 300 | 300 | 175 | 100 | 2.0 | 36 | 0.14 | 85 | 3 | 2 | 1 | 4 | 110 | 24 |
| bastion | 2400 | 1600 | 800 | 110 | 40 | 0.7 | 90 | 0.30 | 90 | 4 | 3 | 4 | 7 | 900 | 60 |

   The `range` and `fuel` columns are the values of the bare hull. Fitted values add the `range` and `fuel` stats of a jump drive (rule 8).

3. `fit0` and `livery`. Empty slots are `null`, and each array length equals its slot count. Missile launchers start with full ammo (`weapon.ammo` per launcher).

| id | fit0 | livery a / b / glow |
| --- | --- | --- |
| sparrow | P pulse_laser | #d8d4c8 / #e0752d / #ffb060 |
| mule | P pulse_laser | #c9b48a / #3d6e8c / #ffc070 |
| drifter | P pulse_laser ×2 | #2b2f3a / #d94f8a / #ff6fd0 |
| packhorse | P pulse_laser; U shield_1 | #b7b9b0 / #e2b02e / #ffd080 |
| caravel | P pulse_laser ×2; T gun_turret; U shield_1 | #e6dfcf / #2f7d5b / #9effc0 |
| leviathan | P pulse_laser; T gun_turret; U shield_1 | #8e8a7c / #c4462d / #ff9050 |
| argosy | P beam_laser; T gun_turret ×2; U shield_2, armour_1 | #efe6d2 / #b8862b / #ffe0a0 |
| stiletto | P pulse_laser; U shield_1, jump_drive_1 | #f2f0ea / #2c5fa8 / #8fd0ff |
| wasp | P pulse_laser ×2; U shield_1 | #c7c2b0 / #d8322a / #ff7050 |
| corsair | P pulse_laser ×2; S seeker_missile; U shield_1 | #2a2622 / #c8302a / #ff4030 |
| marauder | P plasma_cannon, pulse_laser ×2; S seeker_missile; T gun_turret; U shield_2, armour_1 | #3b3530 / #e0a020 / #ff6020 |
| lancer | P pulse_laser, ion_disruptor; S seeker_missile; U shield_2 | #e8e8e8 / #1f4fa0 / #60a0ff |
| warden | P beam_laser, pulse_laser ×2; S seeker_missile ×2; T gun_turret; U shield_2, scanner_2 | #d0d4d8 / #1f4fa0 / #60a0ff |
| bastion | P railgun ×2, beam_laser ×2; S torpedo, seeker_missile ×2; T point_defence ×2, gun_turret ×2; U shield_3, armour_2, scanner_3 | #a8adb4 / #28334a / #80b0ff |

4. `ST.hulls.RULES` (frozen, read by WP-C `ST.ships.stats` and WP-E):
   ```js
   { energyRegenFrac: 0.20,   // energy points regenerated per second = 0.20 × max energy (+ energyRegen stats)
     shieldRegenFrac: 0.08,   // shield points per second = 0.08 × max shield (+ shieldRegen) …
     shieldDelay: 3.0,        // … starting 3 s after the last hit
     cargoMass: 0.5,          // tonnes of effective mass per cargo unit
     sensor: 6000,            // base sensor range in sim units (+ scan stats)
     massLock: 1500, cruiseMul: 8, jumpClear: 2500, jumpCharge: 3.0, landExtra: 400,
     rangeMin: 60, rangeMax: 220,   // addition: band of fitted free-jump range (design 60–220)
     tankHops: 2 }                  // addition: a full tank always covers this many hops at full range
   ```
   Effective acceleration is `accel × accelMul × mass / (mass + Σ item.mass + cargoUsed × cargoMass)`. Top speed is not affected by mass.
5. `size`: 1 small, 2 medium, 3 large, 4 capital. Views scale each model so that its length equals `2 × radius`.
6. Sale semantics, binding for WP-C `shipyardStock`. A hull is offered when all of these hold:
   - `shipyard tier ≥ yardTier`;
   - `dock.tech ≥ techMin`;
   - the `sale` rule passes:
     - `any`: always;
     - `shady`: government `anarchy` or `pirate`, or `services.blackMarket`;
     - `faction`: the dock's system has an owner faction, the government is not `anarchy`/`pirate`, and the player's rep with that owner is ≥ `repMin`.
   - `repMin > 0` only for lancer, warden and bastion.
7. `listPrice` per hull: sparrow 2 400, mule 14 900, drifter 39 800, packhorse 77 400, caravel 179 300, leviathan 659 400, argosy 4 554 500, stiletto 276 400, wasp 31 300, corsair 72 300, marauder 488 300, lancer 160 900, warden 652 900, bastion 9 485 500 (each is hull price plus the fit0 item prices of the equipment table). The test recomputes these values.
8. **Tank and range invariant** (binding for WP-B `ST.routes` and WP-C `ST.ships.stats`). Fitted values are `fuelMax = hull.fuel + Σ item.stats.fuel`, `range = hull.range + Σ item.stats.range` and `fuelRate = hull.fuelRate` (no item or stat changes the fuel rate; mass and cargo do not change it either). A jump of distance d costs `d × fuelRate`. For every hull and every legal fitting:
   - `fuelMax ≥ RULES.tankHops × range × fuelRate − 1e-6` (a full tank covers two hops at full range, so one maximum hop always fits);
   - `RULES.rangeMin ≤ range ≤ RULES.rangeMax`.
   Only items of group `jump` carry `range` or `fuel`, and at most one is fitted, so the 14 × 4 combinations below are exhaustive. Each cell is `fuelMax / 2·range·fuelRate`:

| hull | no drive | jump_drive_1 (+20 range, +4 fuel) | jump_drive_2 (+45, +10) | jump_drive_3 (+80, +18) |
| --- | --- | --- | --- | --- |
| sparrow | 14 / 14.0 (r 70) | 18 / 18.0 (r 90) | 24 / 23.0 (r 115) | 32 / 30.0 (r 150) |
| mule | 22 / 16.9 | 26 / 22.1 | 32 / 28.6 | 40 / 37.7 |
| drifter | 20 / 16.2 | 24 / 19.8 | 30 / 24.3 | 38 / 30.6 |
| packhorse | 30 / 21.0 | 34 / 27.0 | 40 / 34.5 | 48 / 45.0 |
| caravel | 34 / 23.8 | 38 / 29.4 | 44 / 36.4 | 52 / 46.2 |
| leviathan | 50 / 26.4 | 54 / 35.2 | 60 / 46.2 | 68 / 61.6 |
| argosy | 80 / 40.0 | 84 / 50.0 | 90 / 62.5 | 98 / 80.0 |
| stiletto | 40 / 22.4 | 44 / 25.6 (fit0) | 50 / 29.6 | 58 / 35.2 (r 220) |
| wasp | 12 / 12.0 (r 60) | 16 / 16.0 | 22 / 21.0 | 30 / 28.0 (r 140) |
| corsair | 20 / 18.7 | 24 / 23.1 | 30 / 28.6 | 38 / 36.3 |
| marauder | 36 / 22.5 | 40 / 28.5 | 46 / 36.0 | 54 / 46.5 |
| lancer | 18 / 16.0 | 22 / 20.0 | 28 / 25.0 | 36 / 32.0 |
| warden | 36 / 23.8 | 40 / 29.4 | 46 / 36.4 | 54 / 46.2 |
| bastion | 90 / 54.0 | 94 / 66.0 | 100 / 81.0 | 108 / 102.0 |

   Sparrow and wasp without a drive (and with jump_drive_1) sit exactly on the bound; that is why the check uses the tolerance `1e-6` (`2 × 0.1 × 70` is not exactly 14 in floating point). Range spans 60 (wasp, leviathan bare) to 220 (stiletto with jump_drive_3).

**Uses:** none.

### ST.equipment (data-equipment.js)

**Purpose.** All 39 fittable items with slot, tier, price, tech, mass, stat modifiers and full weapon parameters, the 3 service icons, the stat-key vocabulary and the weapon constants.

**Public API**
```js
ST.equipment = {
  LIST: Item[39], BY_ID,
  get(id) → Item | null,
  nameKey(id) → 'startrader.equip.<id>.name',
  descKey(id) → 'startrader.equip.<id>.desc',
  forSlot(slot) → Item[],                         // addition, LIST order
  SERVICES: { gate_pass, paint_job, repair_kit }, // addition: { id, icon, nameKey }
  STAT_KEYS: { [key]: 'add' | 'mul' | 'max' },    // addition
  SLOTS: ['primary','secondary','turret','utility'], // addition
  RULES                                           // addition, see rule 6
};
// Item = Part 0.6 fields + additions:
//   group: string | null   at most one item of a group per ship
//   max:   integer         at most this many of the item per ship (default 99)
// weapon = Part 0.6 fields + addition blast (area radius in sim units, 0 = single target)
```

**Rules**
1. Slot mapping:
   - primary: equip-1 (the six guns);
   - secondary: seeker_missile, torpedo, emp_missile, mine;
   - turret: gun_turret, point_defence;
   - utility: everything else that can be fitted.
   - `gate_pass`, `paint_job` and `repair_kit` are services, not Items.
2. Items. Prices are in credits, mass in tonnes. The icon column gives `[sheet, frame]` with the sheet number only.

| id | slot | tier | group/max | price | techMin | mass | icon | stats |
| --- | --- | ---: | --- | ---: | ---: | ---: | --- | --- |
| pulse_laser | primary | 1 | – | 900 | 0 | 2 | 1,0 | – |
| beam_laser | primary | 2 | – | 9 500 | 4 | 3 | 1,1 | – |
| plasma_cannon | primary | 2 | – | 24 000 | 5 | 5 | 1,2 | – |
| railgun | primary | 3 | – | 52 000 | 7 | 7 | 1,3 | – |
| ion_disruptor | primary | 2 | – | 16 000 | 4 | 3 | 1,4 | – |
| flak_cannon | primary | 1 | – | 7 000 | 3 | 4 | 1,5 | – |
| seeker_missile | secondary | 1 | – | 8 000 | 3 | 3 | 2,0 | – |
| torpedo | secondary | 3 | – | 32 000 | 6 | 8 | 2,1 | – |
| emp_missile | secondary | 2 | – | 21 000 | 5 | 4 | 2,2 | – |
| mine | secondary | 2 | – | 11 000 | 4 | 4 | 2,3 | – |
| gun_turret | turret | 2 | – | 14 000 | 3 | 5 | 2,4 | – |
| point_defence | turret | 2 | – | 22 000 | 5 | 4 | 2,5 | pd 1 |
| shield_1 | utility | 1 | shield | 4 500 | 1 | 3 | 3,0 | shield 60, shieldRegen 2 |
| shield_2 | utility | 2 | shield | 22 000 | 4 | 5 | 3,1 | shield 160, shieldRegen 5 |
| shield_3 | utility | 3 | shield | 85 000 | 7 | 8 | 3,2 | shield 360, shieldRegen 10 |
| armour_1 | utility | 1 | armour | 3 500 | 1 | 8 | 3,3 | hpMul 1.20 |
| armour_2 | utility | 2 | armour | 19 000 | 4 | 14 | 3,4 | hpMul 1.45 |
| armour_3 | utility | 3 | armour | 72 000 | 7 | 20 | 3,5 | hpMul 1.80 |
| engine_1 | utility | 1 | engine | 6 500 | 2 | 3 | 4,0 | speedMul 1.08, accelMul 1.12 |
| engine_2 | utility | 2 | engine | 28 000 | 5 | 4 | 4,1 | speedMul 1.16, accelMul 1.25 |
| engine_3 | utility | 3 | engine | 90 000 | 7 | 5 | 4,2 | speedMul 1.25, accelMul 1.40, turnMul 1.10 |
| afterburner | utility | 2 | afterburner | 12 000 | 3 | 3 | 4,3 | boost 1.6, boostEnergy 22 |
| fuel_scoop | utility | 1 | scoop | 8 500 | 2 | 2 | 4,4 | scoop 1.5 |
| jump_drive_1 | utility | 1 | jump | 11 000 | 3 | 4 | 4,5 | range 20, fuel 4 |
| jump_drive_2 | utility | 2 | jump | 42 000 | 5 | 6 | 5,0 | range 45, fuel 10 |
| jump_drive_3 | utility | 3 | jump | 140 000 | 8 | 8 | 5,1 | range 80, fuel 18 |
| cargo_rack | utility | 1 | max 4 | 2 500 | 0 | 2 | 5,2 | cargo 5 |
| hidden_compartment | utility | 2 | max 2 | 15 000 | 2 | 1 | 5,3 | hidden 4 |
| cargo_scoop | utility | 1 | cargoscoop | 5 500 | 2 | 2 | 5,4 | cargoScoop 1 |
| tractor_beam | utility | 2 | tractor | 17 000 | 4 | 3 | 5,5 | tractor 300 |
| scanner_1 | utility | 1 | scanner | 2 500 | 1 | 1 | 6,0 | scan 1500 |
| scanner_2 | utility | 2 | scanner | 12 000 | 4 | 2 | 6,1 | scan 3000, scanCargo 1 |
| scanner_3 | utility | 3 | scanner | 38 000 | 7 | 2 | 6,2 | scan 5000, scanCargo 1, scanHidden 1 |
| trade_computer | utility | 2 | trade | 11 000 | 4 | 1 | 6,3 | trade 1 |
| repair_drone | utility | 3 | repair | 28 000 | 6 | 3 | 6,4 | repair 1.5 |
| escape_pod | utility | 1 | escape | 3 000 | 1 | 2 | 6,5 | escape 1 |
| docking_computer | utility | 1 | dock | 6 500 | 3 | 1 | 7,0 | autodock 1 |
| cloak | utility | 3 | cloak | 240 000 | 9 | 6 | 7,1 | cloak 1, cloakEnergy 30 |
| ecm | utility | 2 | ecm | 19 000 | 4 | 2 | 7,2 | ecm 0.6 |

   Services: `gate_pass` icon `['equip-7', 3]`, `paint_job` `['equip-7', 4]`, `repair_kit` `['equip-7', 5]`. Their name keys are `startrader.service.<id>.name`. Their prices belong to WP-C (`buyGatePass`, `paint`, `repair`).
3. Weapons. `arc` is in radians, `rate` in shots/s, `speed` in units/s, `range` in units, `energy` per shot (beams: per second), `homing` in rad/s of turn, `blast` in units.

| id | kind | dmg | ion | rate | speed | range | energy | arc | ammo | ammoPrice | homing | blast | color |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| pulse_laser | bolt | 9 | 0 | 3.0 | 900 | 520 | 4 | 0.105 | 0 | 0 | 0 | 0 | #ff4a3d |
| beam_laser | beam | 34 | 0 | 0 | 0 | 380 | 18 | 0.105 | 0 | 0 | 0 | 0 | #ffb347 |
| plasma_cannon | bolt | 34 | 0 | 1.2 | 650 | 480 | 14 | 0.105 | 0 | 0 | 0 | 0 | #6dff7a |
| railgun | bolt | 62 | 0 | 0.6 | 1600 | 900 | 26 | 0.035 | 0 | 0 | 0 | 0 | #a8e0ff |
| ion_disruptor | bolt | 3 | 24 | 1.5 | 750 | 420 | 10 | 0.105 | 0 | 0 | 0 | 0 | #5aa0ff |
| flak_cannon | bolt | 14 | 0 | 2.0 | 700 | 260 | 6 | 0.105 | 0 | 0 | 0 | 40 | #ffd27a |
| seeker_missile | missile | 70 | 0 | 0.5 | 420 | 800 | 0 | 0.6 | 8 | 240 | 2.6 | 0 | #ffe9b0 |
| torpedo | missile | 320 | 0 | 0.2 | 220 | 900 | 0 | 0.4 | 4 | 1500 | 0.9 | 60 | #ff7040 |
| emp_missile | missile | 10 | 140 | 0.33 | 360 | 750 | 0 | 0.6 | 4 | 800 | 2.0 | 50 | #8fd0ff |
| mine | mine | 160 | 0 | 0.5 | 20 | 70 | 0 | 0 | 6 | 400 | 0 | 80 | #ff3050 |
| gun_turret | bolt | 7 | 0 | 2.5 | 850 | 480 | 4 | 3.1416 | 0 | 0 | 0 | 0 | #ff8a5c |
| point_defence | bolt | 4 | 0 | 6.0 | 1200 | 300 | 2 | 3.1416 | 0 | 0 | 0 | 0 | #f4f1e6 |

4. Weapon semantics, binding for WP-E:
   - **bolt:** lives `range / speed` s and hits the first hostile hull in its path.
   - **beam:** hits instantly along the mount heading up to `range`. It applies `dmg × dt` and drains `energy × dt` while fire is held; `rate` and `speed` are unused.
   - **missile:** its seeker acquires a target within `arc` of the heading at launch, turns at `homing` rad/s and lives `range / speed × RULES.missileLifeMul` s.
   - **mine:** dropped backwards at `speed` relative to the owner. It arms after `RULES.mineArm`, detonates when a non-owner hull is within `range` (the trigger radius, the one exception to the 250–900 band) and lives `RULES.mineLife`.
   - `blast > 0` applies full damage at the impact point and linear falloff to 0 at `blast`.
   - `ion` adds to the target's ion load, not to hp.
   - Fixed primaries get `arc` as aim assist. Turrets (`arc = π`) track at `RULES.turretTrack`.
   - `pd: 1` turrets prefer missiles and mines within range over ships.
5. `STAT_KEYS` with aggregation, binding for WP-C `ST.ships.stats`. Starting values: `add` keys start at 0 and are summed; `mul` keys start at 1 and are multiplied; `max` keys start at 0 and take the maximum.
   - **add:** hp, shield, shieldRegen, energy, energyRegen, range, fuel, cargo, hidden, scan, scoop, repair, boostEnergy, cloakEnergy.
   - **mul:** hpMul, speedMul, accelMul, turnMul.
   - **max:** boost, scanCargo, scanHidden, cargoScoop, tractor, trade, escape, autodock, cloak, ecm, pd.

   Meaning:
   - `range`: galaxy units added to the hull's free-jump range.
   - `fuel`: tonnes added to the hull's tank capacity (`fuelMax`). It never adds fuel to the tank by itself.
   - `scoop`: fuel tonnes per second within `3 × star radius`.
   - `tractor`: pulls pods within that range at 120 units/s.
   - `ecm`: each homing missile within 400 units of the ship rolls once against this chance and loses its lock on success.
   - `repair`: hp per second while no shot has hit the ship for 5 s.
   - `boost`: speed multiplier while the afterburner is held; it drains `boostEnergy` per second.
   - `cloak`: the ship is invisible to targeting beyond 600 units while enabled; enabling drains `cloakEnergy` per second.
   - There is deliberately no stat key for `fuelRate`: the fuel rate is a hull constant.
6. `ST.equipment.RULES` = `{ aimAssist: 0.105, turretTrack: 2.5, missileLifeMul: 1.25, mineArm: 1.5, mineLife: 60, maxMinesPerOwner: 8, ionDisableFrac: 0.5, ionDecay: 8 }`. A ship is disabled while `ionLoad ≥ ionDisableFrac × maxHp`, and its ion load decays by 8 points per second.
7. Fitting semantics, binding for WP-C `canFit` and `outfitterStock`:
   - an item fits only its `slot`;
   - at most one item per `group` and at most `max` copies;
   - an outfitter of tier t (1..3) lists items with `tier ≤ t` and `techMin ≤ dock.tech`;
   - tier 0 means no outfitter.
   - Sell-back prices are WP-C's.
8. Invariants:
   - every icon `[sheet, frame]` is unique;
   - the icon order equals Part 0's equip-1…7 listing;
   - every weapon field is finite;
   - every non-weapon has `weapon: null`;
   - every stat key is in `STAT_KEYS`;
   - all primary and turret weapons have `250 ≤ range ≤ 900`, and so do missiles;
   - items with ammo have `ammo > 0` and `ammoPrice > 0`, and all others have both at 0;
   - the stats `range` and `fuel` appear only on items of group `jump`, and each jump drive satisfies `fuel ≥ 2 × range × 0.10` with the margins of ST.hulls rule 8 (the hull table there is the binding check).

**Uses:** none.

### ST.species (data-species.js)

**Purpose.** The 10 species, the 40 character art ids with their species and role, the 6 merchant tempers with their numeric modifiers, and the portrait picker.

**Public API**
```js
ST.species = {
  LIST: Species[10], BY_ID,
  TEMPERS: ['generous','greedy','shrewd','naive','hothead','jovial'],
  TEMPER_INFO: { [temper]: { spread, haggleWin, haggleInsult, bluff, aggression, mood0 } }, // addition
  ROLES: ['merchant','pirate','police','navy','bartender','shipwright','official','giver'],
  ROLE_PREFIX: { merchant:'m', pirate:'p', police:'c', navy:'n', bartender:'b', shipwright:'w',
                 official:'o', giver:'g' },                                                  // addition
  MOODS: ['neutral','talk','pleased','annoyed'],                                            // addition (frame 0..3)
  CHARACTERS: { [charId]: { species, role } },
  sheetOf(charId) → 'char-' + charId,                                                       // addition
  pickChar(rng, role, speciesId?, economy?) → { char, species },                            // addition
  temperKey(t) → 'startrader.temper.<t>'                                                    // addition
};
// Species = Part 0.6 fields + additions: culture (names culture id = species id), weight, econBias { [economy]: mul }
```

**Rules**
1. Species:

| id | weight | voice pitch / rate | econBias | portraitRoles |
| --- | ---: | --- | --- | --- |
| human | 30 | 1.00 / 1.00 | – | merchant: m-human-1, m-human-2; pirate: p-human-1; police: c-human-1; navy: n-human-1; bartender: b-human-1; shipwright: w-human-1; official: o-human-1; giver: g-human-1 |
| saurid | 12 | 0.80 / 0.85 | agri 2, trade_hub 1.5 | merchant: m-saurid-1, m-saurid-2; pirate: p-saurid-1; police: c-saurid-1 |
| aveni | 12 | 1.35 / 1.20 | trade_hub 2, tourism 1.5 | merchant: m-aveni-1, m-aveni-2; pirate: p-aveni-1; police: c-aveni-1; giver: g-aveni-1 |
| chitari | 10 | 1.50 / 1.40 | industrial 2, hightech 1.5 | merchant: m-chitari-1, m-chitari-2; pirate: p-chitari-1; official: o-chitari-1 |
| ossari | 8 | 0.70 / 0.75 | tourism 2, research 1.5 | merchant: m-ossari-1, m-ossari-2; bartender: b-ossari-1 |
| myrr | 6 | 0.60 / 0.60 | agri 2, frontier 1.5 | merchant: m-myrr-1; bartender: b-myrr-1 |
| vitrae | 5 | 1.20 / 0.80 | research 2, mining 1.5 | merchant: m-vitrae-1; navy: n-vitrae-1; giver: g-vitrae-1 |
| synth | 8 | 1.00 / 1.10 | hightech 2, industrial 1.5 | merchant: m-synth-1; pirate: p-synth-1; police: c-synth-1; official: o-synth-1 |
| gorr | 6 | 0.50 / 0.70 | mining 2, refinery 1.5 | merchant: m-gorr-1; pirate: p-gorr-1; shipwright: w-gorr-1 |
| pell | 8 | 1.60 / 1.35 | frontier 2, pirate_haven 1.5 | merchant: m-pell-1, m-pell-2; shipwright: w-pell-1 |

   This is 40 characters in total. Each char id occurs exactly once. Its prefix matches `ROLE_PREFIX[role]` and its middle part is its species id. `nameKey` is `'startrader.species.<id>.name'`.
2. `pickChar(rng, role, speciesId, economy)`:
   - If the given species has portraits for the role, return `{ char: rng.pick(list), species }` (1 draw).
   - Otherwise pick a species with `rng.weighted` among species that have the role, weight `weight × (econBias[economy] || 1)`, then `rng.pick` its list (2 draws).
   - An unknown role falls back to `'merchant'`.
   - The NPC's species always follows the returned portrait.
3. `TEMPER_INFO` values:
   - `spread`: added to WP-C's base spread fraction.
   - `haggleWin` and `haggleInsult`: probabilities of a better price and of an insult. "No change" is `1 − haggleWin − haggleInsult`.
   - `bluff`: added to the player's bluff success chance in dialogue.
   - `aggression`: 0..1, an NPC captain's chance to fight rather than comply or flee.
   - `mood0`: starting mood, −1..1.

| temper | spread | haggleWin | haggleInsult | bluff | aggression | mood0 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| generous | −0.015 | 0.55 | 0.05 | 0.05 | 0.15 | 0.3 |
| greedy | +0.020 | 0.20 | 0.20 | 0.00 | 0.40 | −0.1 |
| shrewd | +0.010 | 0.30 | 0.10 | −0.20 | 0.35 | 0.0 |
| naive | −0.010 | 0.60 | 0.05 | +0.25 | 0.10 | 0.2 |
| hothead | 0.000 | 0.35 | 0.40 | 0.00 | 0.70 | −0.2 |
| jovial | −0.005 | 0.45 | 0.08 | 0.10 | 0.20 | 0.4 |

**Uses:** `ST.rng` Rng methods only, through the passed `rng`.

### Test kit (scripts/startrader-test-kit.mjs)

**Purpose.** One ESM helper used by every `scripts/test-startrader-*.mjs` suite. It loads the core modules into a guarded `vm` sandbox and provides checks, static scans, fake storage, JSON-safety assertions, key collection and a sample world hook.

**Public API**
```js
export const ROOT_DIR;                         // repo root, resolved from import.meta.url
export const APP_DIR = 'ui/js/desktop/apps/startrader';
export const SEED = 'amber-falcon-drift';
export const CORE = ['core','rng','names','data-goods','data-hulls','data-equipment','data-species',
  'galaxy','galaxy-routes','factions','diplomacy','ships','economy','events','npc','player','law',
  'missions-data','missions','dialogue-data','dialogue','sim','sim-weapons','sim-ai','sim-traffic',
  'sim-hails','world','save'];                // 0.4 rows 1–28, in order
export const CORE_EXTRA = ['music-tracks'];    // core but loaded later (row 34)
export const DOM_MODULES = [/* rows 29–33, 35–62 of 0.4 in order, without music-tracks */];
export const ALL_MODULES;                      // the 62 names of 0.4 in loader order
export function createSandbox() → object;      // guarded globals, see rule 1
export function loadInto(sandbox, modules, { need = [] } = {}) → { loaded: string[], missing: string[] };
export function loadCore(extraModules = [], { need = ['core','rng'] } = {}) → ST;  // sandbox.StarTrader
export function loaderModules() → string[] | null;      // startrader entry of module-loader.js
export function checkLoaderOrder() → { ok: boolean | null, order, missing, unknown, misordered };
export async function check(name, fn) → void;  // PASS / FAIL + exit(1)
export function skip(name, reason) → void;     // prints SKIP
export function summary() → void;              // prints "ok <n> checks in <ms> ms"
export function scanCore(moduleName) → string[];        // violations of the core static rules
export function lineCount(relPath) → number;
export function fakeStorage(initial = {}, { quotaBytes = Infinity } = {}) → Storage;
export function assertJsonSafe(value, label = 'value') → void;
export function jsonClone(value) → value;      // JSON round trip, host realm
export function readFragment(wpLetter) → { [key]: string };   // assets/startrader/i18n/en/<wp>.json
export function collectTextRefs(value) → string[];            // every TextRef key found, deep
export function setWorldFactory(fn) → void;    // fn(ST, opts) → World
export function sampleWorld(ST, opts = {}) → World;
export function fittedFuelRange(ST, hullId, utilityIds) → { fuelMax, range, fuelRate };  // addition, see rule 12
```

**Rules**
1. `createSandbox()`:
   - Globals are exactly `console, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, Date, Uint8Array, Uint16Array, Int16Array, Uint32Array, Float32Array, Float64Array`.
   - `Math` is `Object.create(Math)` with `random` throwing `Error('Math.random in core')`.
   - `Date` is a subclass whose static `now()` and argument-less constructor throw `Error('Date.now in core')`.
   - `window`, `document`, `localStorage`, `fetch`, `setTimeout`, `setInterval` and `requestAnimationFrame` are **not** defined, so `root` resolves to the context's `globalThis`.
2. `loadInto` runs each `<APP_DIR>/<name>.js` with `vm.runInContext(code, sandbox, { filename })` in the given order. Missing files are collected in `missing`. If any name in `need` is missing it throws `Error('startrader-test-kit: missing module <name>')`. The result is also stored as `sandbox.__load` for diagnostics.
3. `loadCore(extra, { need })` creates a fresh sandbox per call and loads `CORE` followed by `extra` in the given order, which must come from `CORE_EXTRA` or a reported split file. It returns `sandbox.StarTrader`. Each suite passes the modules of its own WP and their dependencies as `need`. For example WP-A uses `need: CORE.slice(0, 7)`.
4. `loaderModules()`:
   - Reads `ui/js/desktop/core/module-loader.js` and finds `/['"]?startrader['"]?\s*:\s*\{/`.
   - Takes the text up to the closing `]` of its `scripts` array and collects `/\/js\/desktop\/apps\/startrader\/([a-z0-9-]+)\.js/g` in order.
   - The `three-runtime.js` vendor line is ignored.
   - Returns `null` when the entry does not exist yet.
5. `checkLoaderOrder()`:
   - `ok: null` when `loaderModules()` is `null`.
   - Otherwise `ok` is true iff all three hold:
     - (a) the loader entries filtered to `CORE ∪ CORE_EXTRA` equal `CORE.concat(CORE_EXTRA)` exactly;
     - (b) every loader entry is in `ALL_MODULES` (`unknown` lists the others);
     - (c) `app` is last.
   - `missing` lists names of `ALL_MODULES` absent from the loader. It is reported but not fatal, because the loader grows wave by wave.
   - A WP that splits a core module reports the new name, and the coordinator adds it to `CORE`/`ALL_MODULES` in the kit.
6. `check(name, fn)` awaits `fn()`. On success it prints `PASS <name>`. On a throw it prints `FAIL <name>` plus the stack and calls `process.exit(1)`. Names are `area.topic` in lower case.
7. `scanCore(name)` returns one string per violation:
   - lines matching any of `/Math\.random\s*\(/`, `/Date\.now\s*\(/`, `/\b(setTimeout|setInterval|requestAnimationFrame)\b/`, `/\b(document|window|localStorage)\s*\./`, `/\.innerHTML\b/`, `/\beval\s*\(/`, `/new\s+Function\b/`, `/https?:\/\//`, `/\bimport\s*\(/`, `/\bfetch\s*\(/`;
   - a missing line-1 header `/* StarTrader <module>: … DOM-free. */`;
   - 1 000 lines or more.
   - The pattern `typeof window !== 'undefined' ? window : globalThis` is whitelisted.
8. `fakeStorage` returns `{ get(key) → string | null, set(key, value), remove(key), keys() → string[], dump() → object, bytes() → number }`.
   - `set` stores `String(value)`.
   - When the total `key.length + value.length` would exceed `quotaBytes`, `set` throws an `Error` with `name = 'QuotaExceededError'` and leaves the store unchanged.
9. `assertJsonSafe(v)` throws, naming the path (for example `world.player.cargo.ore`), when it finds any of:
   - functions, symbols, `undefined` inside arrays, non-finite numbers, typed arrays, `Map`/`Set`/`Date`;
   - objects whose prototype is neither `null` nor a realm's `Object.prototype` (checked via `Object.getPrototypeOf(Object.getPrototypeOf(o)) === null`, so sandbox objects pass);
   - cycles.
10. `sampleWorld(ST, opts)`:
    - If a factory was set with `setWorldFactory`, use it.
    - Otherwise, if `ST.world && ST.world.create` exists, return `ST.world.create({ seed: SEED, scenario: 'trader', name: 'Tester', difficulty: 'normal', ...opts })`.
    - Otherwise return a hand-built minimal `World` of shape 0.8:
      - `v: ST.VERSION`, `seed: SEED`, `day: 0`;
      - `player` from `ST.player.create` when present, else a literal with a sparrow built from `ST.hulls.get('sparrow').fit0`, 2 000 credits and empty maps;
      - `loc: { g: 0, s: 0, dock: null, pos: null }`;
      - empty `diplo`, `markets`, `merchants`, `known`, `missions: { active: [], boards: {}, done: 0 }`, `events`, `news`, `log`, `flags`;
      - `settings: { difficulty: 'normal' }`.
    - This fallback is the hook that later parts replace by implementing `ST.world.create`.
11. The kit reads only tracked files and spawns no processes.
12. `fittedFuelRange(ST, hullId, utilityIds)` computes, from the catalogues alone, `fuelMax = hull.fuel + Σ stats.fuel`, `range = hull.range + Σ stats.range`, `fuelRate = hull.fuelRate` over the given utility item ids. It is the reference against which WP-A checks ST.hulls rule 8 and WP-B and WP-C check their own `shipStats`.

**Uses:** `ST.world.create` (WP-C) and `ST.player.create` (WP-C), only in `sampleWorld` and only when present; `ST.ships.stats` (WP-C), only in the test `fuel.jump-invariant` and only when present.

### Texts

All WP-A English strings go into `assets/startrader/i18n/en/a.json`. WP-A writes them and WP-M translates them. No placeholders are used.

| scheme | example | count |
| --- | --- | ---: |
| `startrader.goods.<id>.name` / `.desc` | `startrader.goods.fuel_cells.name` = "Fuel Cells" | 72 |
| `startrader.goods.cat.<cat>` | `startrader.goods.cat.hightech` = "High tech" | 8 |
| `startrader.economy.<economy>` | `startrader.economy.pirate_haven` = "Pirate haven" | 11 |
| `startrader.legal.<legal>` | `startrader.legal.restricted` = "Restricted" | 3 |
| `startrader.hull.<id>.name` / `.desc` / `.role` | `startrader.hull.leviathan.role` = "Bulk hauler" | 42 |
| `startrader.equip.<id>.name` / `.desc` | `startrader.equip.ion_disruptor.desc` | 78 |
| `startrader.service.<id>.name` | `startrader.service.paint_job.name` = "Paint job" | 3 |
| `startrader.slot.<slot>` | `startrader.slot.turret` = "Turret" | 4 |
| `startrader.stat.<key>` | `startrader.stat.shieldRegen` = "Shield regeneration"; `startrader.stat.fuel` = "Fuel tank" | 33 |
| `startrader.species.<id>.name` / `.desc` | `startrader.species.myrr.name` = "Myrr" | 20 |
| `startrader.temper.<t>` / `.desc` | `startrader.temper.hothead` = "Hot-tempered" | 12 |
| `startrader.role.<role>` | `startrader.role.shipwright` = "Shipwright" | 8 |
| `startrader.mood.<mood>` | `startrader.mood.annoyed` = "Annoyed" | 4 |

That is about 298 keys. Descriptions are 1–2 sentences of at most 160 characters each. The three jump drive descriptions mention both the longer range and the larger tank (for example `startrader.equip.jump_drive_2.desc` = "A stronger drive core with its own fuel cell: longer jumps and a bigger tank."). Hull names keep the English product name in every locale unless a translator has a reason to change it. Generated names, specialty names included, are never keys.

### Tests

`scripts/test-startrader-core.mjs` (`need: CORE.slice(0, 7)`), one line per check:
- `kit.sandbox`: the A modules load, `window` is undefined, `Math.random` and `Date.now` throw inside the sandbox.
- `kit.loader-order`: `checkLoaderOrder()`; prints SKIP when `ok === null`.
- `kit.json-safe`: `assertJsonSafe` rejects a function, a Float32Array, NaN, a Map and a cycle, and accepts a nested sandbox object.
- `kit.storage`: `fakeStorage` round trip, `remove`, and the quota error leaves the store unchanged.
- `static.core-rules`: `scanCore` is empty for the 7 A files, each below 1 000 lines.
- `util.angles`: `wrapAngle` stays in (−π, π] over 10 000 values; `wrapAngle(−π) === π`; `turnToward` clamps and takes the short way.
- `util.math`: `clamp`/`lerp`/`invLerp`(a = b → 0)/`smooth`/`round`/`sum`/`dist`/`dist2`.
- `util.colour`: `rgb(hex(r, g, b))` round trip; `#abc` expansion; `mixHex` endpoints; `shadeHex` ±1 gives white and black.
- `util.misc`: `byId` throws on a duplicate; `deepCopy` is independent; `text` returns `{ key, params: {} }`.
- `rng.golden`: `hash32('startrader')`, `seedOf(SEED, 'galaxy', 3)` and the first 5 `next()` of `stream(SEED)` equal values pinned at implementation (changing them is a breaking change).
- `rng.determinism`: equal labels give equal 1 000-draw sequences; differing labels and `3` versus `'3'` differ.
- `rng.state`: `fromState(r.state())` continues identically after 137 draws.
- `rng.distribution`: over 100 000 draws, mean 0.5 ± 0.01; each `int(10)` bucket 10 % ± 1 %; `gauss` mean 0 ± 0.02 and sd 1 ± 0.02.
- `rng.draw-counts`: each method consumes the number of draws listed in rule 7.
- `rng.helpers`: `weighted` with all-zero weights is uniform; `shuffle` is a permutation; `sample` returns distinct items; empty `pick` gives undefined.
- `names.charset-length`: 2 000 names per generator and culture match the charset and MAX.
- `names.determinism`: equal rng states give equal names for every generator.
- `names.unique`: 400 system names through `unique` are all distinct and within MAX.
- `names.blocklist`: 20 000 mixed names contain no BLOCK substring.
- `goods.catalogue`: 36 ids in icon order with icons, categories, legality, `water` lowest and `antimatter` highest.
- `goods.routes`: prod and cons are non-empty and disjoint; each economy has an export and at least 3 imports (rule 2).
- `hulls.catalogue`: 14 ids, and radius and cargo match the scale facts; price bounds (sparrow 1 500, argosy 4 500 000, bastion 9 000 000); speeds 90..260; repMin only on lancer, warden and bastion.
- `hulls.fit0`: every fit0 array length equals its slot count, every item's slot matches, groups and max hold; the `listPrice` table matches.
- `fuel.jump-invariant`: for all 14 hulls × {no drive, jump_drive_1, jump_drive_2, jump_drive_3}, `fittedFuelRange` gives `fuelMax ≥ 2·range·fuelRate − 1e-6`, `60 ≤ range ≤ 220`, and equals the ST.hulls rule 8 table; when `ST.ships.stats` is loaded, its `fuelMax`/`range`/`fuelRate` agree for the same fittings.
- `fuel.only-jump-items`: no item outside group `jump` has a `range` or `fuel` stat, and no item has a `fuelRate` stat (so the 56 combinations are exhaustive for every utility fitting).
- `equipment.catalogue`: 39 items, the slot mapping, unique icons in the listed order, the services' icons.
- `equipment.weapons`: all weapon fields are finite, range bands and ammo rules hold (rule 8), `weapon` is null for non-weapons.
- `equipment.stats`: every stat key is in `STAT_KEYS`; `mul` values are > 0.
- `species.catalogue`: 10 species and 40 characters, each once, prefix and species consistent, every role has at least 1 character.
- `species.pickChar`: direct hit (1 draw), fallback (2 draws), species follows the portrait, unknown role becomes merchant.
- `species.tempers`: 6 tempers with complete `TEMPER_INFO`, `haggleWin + haggleInsult < 1`.
- `catalogue.frozen`: every LIST entry and its nested objects are frozen.
- `keys.fragment`: every `nameKey`/`descKey`/`catKey`/`econKey`/`roleKey`/`temperKey` and every table key above exists in `a.json`; a.json has only `startrader.` keys and no empty values.

### Risks

- **Balance.** The price ladder and the hull and weapon numbers are first-pass. WP-C's equilibrium formula decides the real margins, so the 0.65 / 1.40 intent must be honoured or route profits will be flat or exploitable.
- **Pinned randomness.** Golden rng values make any later change to hash32, mix or mulberry32 a save-breaking change for every seed. Treat rng.js as frozen once pinned.
- **Tank invariant is tight.** Sparrow and wasp (bare and with jump_drive_1) sit exactly on `fuelMax = 2·range·fuelRate`. Any later change to a hull's fuel, fuelRate or range, or to a drive's numbers, must re-run `fuel.jump-invariant`; a difficulty modifier on fuel cost would break it and must instead scale the price of fuel.
- **Utility slot pressure.** Small hulls (2 utility slots) must choose between shield, cargo rack and jump drive. That is intended, but WP-G must make the trade-off visible.
- **Mines.** The mine trigger radius (`range = 70`) is the documented exception to the 250–900 band. WP-E and WP-J must not use `weapon.range` of mines for targeting UI.
- **Loader drift and English names.** The loader check depends on WP-M's loader entry and SKIPs until then, so the coordinator must re-run it after registration. Generated proper names contain English words; this is accepted per the design, though a locale reviewer may flag it.

### API additions

- `ST.APP_ID`, `ST.STORAGE_PREFIX`: one source for the app id and the storage key prefix (0.11).
- `ST.util.dist2`, `ST.util.angleDiff`: hot-path helpers for the sim and AI.
- `Rng.sample(arr, n)`: distinct picks without a shuffle (missions, specialties).
- `ST.names.unique`, `ST.names.roman`, `ST.names.root`, `ST.names.CULTURES`, `ST.names.MAX`: uniqueness per galaxy, numbering, coined roots for WP-B, testable limits.
- `ST.goods.ECONOMIES`, `catKey`, `econKey`, `bias`, `byCategory`: the economy id list that `prod`/`cons` are keyed by; UI keys; demand sign for WP-C and WP-H overlays.
- `ST.hulls.roleKey`, `listPrice`, `RULES`; Hull fields `fit0`, `livery`, `sale`, `yardTier`: purchase bundle, default livery without a manifest, shipyard gating, shared flight constants.
- `ST.hulls.RULES.rangeMin`, `rangeMax`, `tankHops`: the fitted range band (60–220) and the two-hops-per-tank guarantee that WP-B's planner relies on.
- `ST.equipment.forSlot`, `SERVICES`, `STAT_KEYS`, `SLOTS`, `RULES`; Item fields `group`, `max`; weapon field `blast`: outfitter lists, service icons, the stat aggregation contract, weapon constants, area damage.
- `ST.species.TEMPER_INFO`, `ROLE_PREFIX`, `MOODS`, `sheetOf`, `pickChar`, `temperKey`; Species fields `culture`, `weight`, `econBias`: haggling and dialogue modifiers, portrait selection, the art sheet id.
- Kit exports beyond `loadCore`: `createSandbox`, `loadInto`, `loaderModules`, `checkLoaderOrder`, `check`, `skip`, `summary`, `scanCore`, `lineCount`, `fakeStorage`, `assertJsonSafe`, `jsonClone`, `readFragment`, `collectTextRefs`, `setWorldFactory`, `sampleWorld`, `fittedFuelRange`, plus the constants `CORE`, `CORE_EXTRA`, `DOM_MODULES`, `ALL_MODULES`, `SEED`, `APP_DIR`, `ROOT_DIR`. `fittedFuelRange` is the shared reference for the tank invariant.

### Requests to other work packages

- **WP-C `ST.ships.stats`:** aggregate item stats by `ST.equipment.STAT_KEYS` and apply `ST.hulls.RULES` (energy and shield regen, shield delay, mass-based acceleration, sensor base). Return `fuelMax = hull.fuel + Σ fuel`, `range = hull.range + Σ range` (clamped to `RULES.rangeMin..rangeMax`) and `fuelRate = hull.fuelRate` with no further modifier, so that `fittedFuelRange` and `stats` agree. `canFit` honours `slot`, `group` and `max`.
- **WP-C `ST.player` (unfit / sell of a jump drive, `refuel`):** when a refit lowers `fuelMax`, clamp `ShipState.fuel` to the new `fuelMax` (the excess is lost, not refunded); `refuel` fills up to `fuelMax`.
- **WP-C `ST.player.shipyardStock` / `outfitterStock`:** gate hulls by `yardTier`, `techMin`, `sale` and `repMin`, and items by tier ≤ outfitter tier and `techMin`. `buyShip` charges `ST.hulls.listPrice` and fits `fit0` with full ammo.
- **WP-C `ST.economy` / `ST.npc`:** use `prod`/`cons` only with `tech ≥ techMin` for production, follow the bias→price intent (0.65 / 1.40 × base), use `TEMPER_INFO` for spread and haggling, and use `ST.species.pickChar` for every portrait.
- **WP-B `ST.routes.plan` / `neighbors` / `check`:** the planner may rely on ST.hulls rule 8 (one hop at full range always fits a full tank, two fit). As defence in depth it plans with `effRange = min(shipStats.range, shipStats.fuelMax / (RULES.tankHops × shipStats.fuelRate))`, which equals `range` for every catalogue fitting; `check` still refuses a hop when the current `fuel < distance × fuelRate`. `shipStats` must carry `fuelMax` (from WP-C).
- **WP-B `ST.galaxy` / `ST.factions`:** take dockable `economy` values from `ST.goods.ECONOMIES`, and use `ST.names.unique` for galaxy, system, station and faction names and faction shorts.
- **WP-E `ST.simWeapons` / `ST.simAi`:** implement the weapon semantics of rules 4–6 of ST.equipment, including `blast`, `pd`, `ecm` and the mine trigger radius.
- **WP-M `module-loader.js` / `scripts/startrader-i18n.mjs`:** keep the startrader script order exactly as in 0.4, so that `checkLoaderOrder()` passes. Merge `assets/startrader/i18n/en/a.json` into `ui/lang/startrader/*.json`.

### Review notes

- Finding 1 (minor, jump drives vs full tank): resolved by giving the jump drives a fuel stat (jd1 +4, jd2 +10, jd3 +18). The values were derived from the worst hull per drive (sparrow/wasp for jd1 and jd2, corsair for jd3) and give `fuelMax ≥ 2·range·fuelRate` for all 56 hull × drive cases (ST.hulls rule 8 table). A test covers every combination (`fuel.jump-invariant`).
- Finding 2 (important, same issue): resolved the same way, with the stronger two-hop form so that both readings of B's invariant (1× and 2×) hold. `fuel.only-jump-items` proves that no other utility item changes fuel, range or fuel rate, so the 14 × 4 check covers every utility combination. `RULES.rangeMin/rangeMax/tankHops` were added. Defensive `effRange = min(range, fuelMax/(2·fuelRate))` is requested from WP-B, with `fuelMax` in `shipStats` requested from WP-C, plus clamping the tank on refit. listPrice values are unchanged because the drive prices did not change.

## Part B — Universe, routes, factions and diplomacy (WP-B)

Conventions for this part:
- "Galaxy units" (gu) are map coordinates inside the 1000×1000 galaxy square, with y pointing up. Jump ranges (60–220) and lane lengths are in gu. Sim units only apply inside a system (orbits, radii).
- Every random draw comes from `ST.rng.stream(seed, 'gal', g, <stage>, ...)`, using the labels given per rule. Each stage has its own stream, so a change in one stage leaves the others unchanged.
- `hsl(h, s, l)` means the standard HSL→RGB conversion (h in degrees mod 360, s and l in 0..1), rounded per channel and passed to `ST.util.hex`.
- Colour distance used everywhere: `cdist(x, y) = sqrt(2·Δr² + 4·Δg² + 3·Δb²)`, computed on 0..255 channels from `ST.util.rgb`.
- `round1(v) = Math.round(v*10)/10`.
- Core files use only `+ − × ÷`, `Math.sqrt/floor/round/min/max/abs/atan2/cos/sin` and the Rng.
- **Shared vocabularies.** WP-B owns no economy, temper or crime ids. Economy ids are exactly WP-A's `ST.goods.ECONOMIES`, in A's order: `'agri','mining','industrial','refinery','hightech','tourism','military','research','trade_hub','frontier','pirate_haven'`. Every table in this part that is keyed by economy uses these strings literally. WP-B emits no temper or crime ids.
- **Ethos scale.** Every ethos axis (`law`, `war`, `open`) runs from −1 to 1. For law, −1 is lawless and 1 is strict. For war, −1 is pacifist and 1 is belligerent. For open, −1 is closed or xenophobic and 1 is open to trade. A consumer that thinks in 0..1 converts with `x01 = (x + 1)/2`, that is `x = 2·x01 − 1`.
- **File split.** The galaxy generator spans three files, loaded in this order before `galaxy-routes.js`: `galaxy.js` (API, caches, universe, gate graph, stage orchestration, startDock), `galaxy-layout.js` (shapes, gate systems, stars, bodies, belts, dock sites) and `galaxy-attrs.js` (dockable attributes, security, havens, black markets, specialties). Rules 1–21 are numbered across all three files, and "galaxy rule N" refers to that numbering.

### ST.galaxy (galaxy.js)

Purpose: the public API of the universe. It builds the 64-galaxy universe and the gate graph, runs the generation stages for one galaxy on demand (delegating to `ST.galaxyLayout`, `ST.routes`, `ST.factions` and `ST.galaxyAttrs`), and owns all galaxy caches.

Public API
```js
ST.galaxy = {
  START_G: 27,                                   // starting galaxy for every scenario
  SHAPES: ['spiral2','spiral4','barred','elliptical','ring','irregular','cluster'],
  STAR_CLASSES: ['O','B','A','F','G','K','M','wd','ns'],
  BODY_KINDS: ['terran','ocean','desert','jungle','ice','tundra','lava','barren','toxic','gasgiant','city','station','asteroid'],
  GOVERNMENTS: ['democracy','corporate','monarchy','theocracy','military','commune','anarchy','pirate'],
  ECONOMIES: ST.goods.ECONOMIES,                 // the SAME array object (alias); never a copy
  universe(seed) → Universe,                     // cheap (< 3 ms), cached (max 2 seeds)
  stub(seed, g) → GalaxyStub | null,             // = universe(seed).galaxies[g]
  layout(seed, g) → Layout,                      // positions only, cached (max 8)
  galaxy(seed, g) → Galaxy | null,               // full galaxy, cached LRU max 3
  system(seed, g, s) → System | null,
  dockables(system) → Dockable[],                // dockables of that system in body order
  dock(seed, dockId) → Dockable | null,
  body(seed, bodyId) → Body | null,
  parseId(id) → { g, s, b } | null,              // 'g3-s17' → {g:3,s:17,b:null}; 'g3-s17-b2' → b:2; else null
  systemsNear(galaxy, s, radius) → s[],          // system INDEXES (not System objects), other systems within
                                                 // radius gu, nearest first, ties by s; map via galaxy.systems[i]
  startDock(seed, scenario) → dockId,            // scenario 'trader'|'smuggler'|'hunter'|'pirate'
  clearCache() → void                            // clears the galaxy, layout, universe, routes and factions caches
};
// Shapes from 0.7, with these additions and precisions:
Galaxy   += { techBias, dangerBias }                         // copied from the stub
gates[i] += { angle }                                        // radians; the gate sits in the system at radius 9000 sim units
Body.rings  = { r0, r1, color } | null                       // sim units; color '#rrggbb'
Body.parent = index of the parent body in system.bodies, or -1 for none (test with parent >= 0, never truthiness)
Dockable.economy ∈ ST.goods.ECONOMIES                        // exactly A's ids, e.g. 'trade_hub', 'pirate_haven'
Dockable.clan = clan factionKey ('g3-c0') | null             // non-null only on pirate-haven docks
Dockable.pop  = 0..10 population magnitude (m ≈ 10^(m−1) million inhabitants)
// The static owner of a dock's system is galaxy.owner0[s]; the current owner is ST.diplomacy.ownerKey(seed, state, s).
Layout = { g, shape, n, pts: [x, y][] }                      // gu, index = s
```

Rules
1. **Universe.**
   - `key = ('0000000'+ST.rng.hash32(seed).toString(16)).slice(-8)`.
   - Galaxy `g`: `row = floor(g/8)`, `col = g%8`. With stream `('uni', g)`: `mx = (col + 0.5 + range(−0.28,0.28))·125` and `my = (row + 0.5 + range(−0.28,0.28))·125`.
   - Draw order per galaxy: `name = ST.names.galaxy(rng)`; `shape = weighted` with spiral2 18, spiral4 14, barred 14, elliptical 16, ring 10, irregular 14, cluster 14; `size = irange(60,110)` (= the system count n); `techBias = round1(clamp(gauss()·0.75, −1.5, 1.5))`; `dangerBias = round(100·(0.05 + 0.9·next()^1.2))/100`; palette hue `h0 = next()·360`.
   - Palette: `a = hsl(h0, .70, .55)`, `b = hsl(h0 + pick([30,150,180,210]), .65, .50)`, `c = hsl(h0+60, .50, .70)`, `sky = hsl(h0, .45, .07)`.
   - `START_G` is clamped to `techBias ≥ 0.3` and `dangerBias ≤ 0.35`.
2. **Gate graph (`links`).**
   - Nodes are the 64 galaxies. Candidate edges are the 8-neighbourhood ("king") grid edges, 210 in total. Every edge gets the weight `seedOf(seed,'link',min,max)/2^32`.
   - (a) Kruskal over the orthogonal edges only (112), lightest first, gives a spanning tree (63 edges).
   - (b) Leaf fix: in ascending g, every galaxy with degree < 2 adds its lightest unused king edge to a galaxy with degree ≤ 3. A diagonal edge is skipped if it would cross the other diagonal of the same 2×2 cell. If no such edge exists, link to the nearest galaxy by Chebyshev distance that has degree ≤ 3 and is not yet linked (ties by g). Such a galaxy always exists, because the degree sum is ≤ 2·(63+64).
   - (c) Extras: every remaining orthogonal edge, in weight order, is added with probability 0.15 (stream `('uni','extra')`) if both ends have degree ≤ 3.
   - Invariants: connected, and `2 ≤ degree ≤ 4` for all 64 galaxies. `links` is sorted ascending.

(Rules 3–8 are in ST.galaxyLayout; rules 10–18 are in ST.galaxyAttrs.)

9. **Galaxy stages, in this exact order** (orchestrated by `galaxy()`):
   1. layout (`ST.galaxyLayout.points`, rule 3);
   2. per system s: name (`ST.names.system`, regenerated up to 5× while it duplicates, then the suffix ' II' / ' III'), then `star`, `bodies`, `belt` and `docks` from ST.galaxyLayout (rules 5–8);
   3. lanes `ST.routes.mst(galaxy)`;
   4. gates (`ST.galaxyLayout.gateSystem`, rule 4);
   5. `ST.factions.build(seed, galaxy)`, which builds majors, capitals and territory, sets `galaxy.factions` and `owner0`, and returns `{ depth }`;
   6. `ST.galaxyAttrs.dockables(seed, galaxy, depth)`: unique names (rule 16), then rules 10–14, without specialties;
   7. `ST.galaxyAttrs.security(seed, galaxy, depth)` (rule 15);
   8. `ST.factions.buildClans(seed, galaxy)`, which picks the havens and calls `ST.galaxyAttrs.applyHaven` for each one (rule 17);
   9. `ST.galaxyAttrs.blackMarkets(seed, galaxy)`: rule 18 first, then specialties (the last bullets of rule 14).

   Stages 6–9 use the stream `('gal',g,'attr',s)`, except unique names (`('gal',g,'uname',s)`).
19. **`startDock`.** Uses only `START_G`. Filters per scenario, tried in order, each relaxed step by step until one matches; the choice is by score, with ties broken by system index then body index:
    - trader: owned, security0 ≥ 4, tech ≥ 5, shipyard ≥ 1 → relax to security0 ≥ 3 → any owned. Score `traffic0·10 + tech`. Docks with `clan !== null` are excluded.
    - smuggler: security0 ≤ 2 and blackMarket → security0 ≤ 2 → any. Score `−security0·10 + pop`. Docks with `clan !== null` are excluded.
    - hunter: admin, security0 ≥ 3, tech ≥ 4 → admin → any. Score `tech·10 + traffic0`. Docks with `clan !== null` are excluded.
    - pirate: the first entry of `clans[0].havens`, so `dock.clan === 'g27-c0'`. A clan always exists in START_G.
20. **Caching.** Galaxy LRU 3 keyed `seed+'|'+g`; layout LRU 8; universe 2. Returned objects are shared and must not be mutated by callers (tests deep-compare them before and after use). Regenerating after `clearCache()` deep-equals the earlier result.
21. **Performance.** `galaxy()` for n = 110 takes < 40 ms in Node (median of 5 cold runs, measured on 8 galaxies). `universe()` takes < 3 ms.
22. **Vocabulary guard.**
    - At load, galaxy.js throws `Error('startrader: ST.goods.ECONOMIES missing')` if `ST.goods.ECONOMIES` is not an array of 11 strings.
    - `ST.galaxy.ECONOMIES === ST.goods.ECONOMIES` holds as identity.
    - WP-B source files contain none of the strings `'tradehub'`, `'piratehaven'` or `'haven'` used as an economy id.
23. **File sizes.** galaxy.js ≤ 400 lines, galaxy-layout.js ≤ 500, galaxy-attrs.js ≤ 450. All three are core, attach to `ST`, and do no work at load besides the guard of rule 22. Calls between them happen only at run time, so load order inside the trio does not matter for correctness. The order is still fixed as galaxy.js, galaxy-layout.js, galaxy-attrs.js.

Uses: `ST.rng.stream`, `ST.rng.seedOf`, `ST.rng.hash32`, `ST.util.clamp`, `ST.util.dist`, `ST.util.hex`, `ST.names.galaxy`, `ST.names.system`, `ST.goods.ECONOMIES`, `ST.routes.mst`, `ST.factions.build`, `ST.factions.buildClans` (WP-B internal: `ST.galaxyLayout.*`, `ST.galaxyAttrs.*`).

### ST.galaxyLayout (galaxy-layout.js)

Purpose: the geometry of a galaxy: system positions per shape, the selection of gate systems, stars, natural bodies with rings and moons, belts and dockable sites. Internal to WP-B; no other work package calls it.

Public API
```js
ST.galaxyLayout = {
  points(seed, g, shape, n) → [x, y][],                       // rule 3; used by ST.galaxy.layout
  gateSystem(seed, g, h) → s,                                 // rule 4; needs only layout(seed,g) and stub(seed,g)
  star(seed, g, s) → { star: { cls, color, radius, binary }, H },   // rule 5; H = habitable orbit (not stored)
  bodies(seed, g, s, star, H, systemName, palette) → Body[],  // rule 6; natural bodies, dock null, i = index
  belt(seed, g, s, bodies) → { r0, r1 } | null,               // rule 7
  docks(seed, g, s, system) → number[]                        // rule 8; appends artificial bodies to
                                                              // system.bodies, returns dock-site body indexes
                                                              // in pick order; does not create Dockables
};
```

Rules
3. **Layout (stream `('gal',g,'layout')`).**
   - Candidates are drawn per shape, relative to the centre (500,500). `t = next()`, `φ0 = next()·2π`, and `gs = gauss()`:
     - `spiral2`/`spiral4` (k = 2/4 arms): with p 0.15 bulge (`r = |gs|·70`, uniform angle). Otherwise arm `a = int(k)`, `u = next()^0.7`, `r = 40 + 400u`, `θ = φ0 + a·2π/k + u·3π`, point = polar(r,θ) + (gauss·σ, gauss·σ) with `σ = 18 + 30u`.
     - `barred`: p 0.30 bar (`x = range(−220,220)`, `y = gauss·25`, rotated by φ0). p 0.55 arm (2 arms from the bar ends, `r = range(220,440)`, `θ = φ0 + a·π + (r−220)/220·1.6π`, σ 28). Otherwise bulge σ 60.
     - `elliptical`: `(gauss·190, gauss·120)` rotated by φ0, rejected if r > 460.
     - `ring`: p 0.8 `r = 330 + gauss·35`, uniform angle; otherwise core `r = |gauss|·60`.
     - `irregular`: `irange(3,5)` blobs, centres uniform in r < 300, `σ = range(60,140)`, `weight = range(0.5,1.5)`; a candidate picks a blob by weight and gets a gaussian offset.
     - `cluster`: `irange(6,9)` clump centres (rejection sampled in r < 380, spacing ≥ 180, giving up after 200 tries), σ 45; p 0.10 of the candidates are uniform in r < 450.
   - A candidate is rejected if it lies outside [30, 970]² or if an accepted point lies within `dmin`. `dmin`: 40 for spirals, barred, elliptical and irregular; 36 for ring; 30 for cluster. Use a cell grid of size dmin for the check.
   - After 60·n candidates without reaching n points, set `dmin ×= 0.9` (floor 22) and continue, keeping the points already accepted. `s` = order of acceptance; coordinates are rounded to 0.1.
4. **Gate systems.**
   - For a link g→h: `θ = atan2(my_h − my_g, mx_h − mx_g)`.
   - Candidates are systems of g with radial distance `rs ≥ 220` from (500,500), or all systems if none qualify. Score `= cos(angle_s − θ)·rs/500`. The highest score not already used as a gate of g wins (ties: lower s).
   - Links are processed in ascending h. `gateSystem(seed, g, h)` uses only `layout(seed,g)` and `stub(seed,g).links`.
   - The gate entry is `{ s, toG: h, toS: gateSystem(seed, h, g), angle: θ }`, so both directions agree by construction.
   - `System.gate = true` for gate systems.
5. **Stars (stream `('gal',g,'star',s)`).**
   - Class weights: M 30, K 20, G 14, F 10, A 6, B 3, O 1, wd 5, ns 2, binary 9.
   - "binary" sets `binary: true` and picks `cls` from F 2, G 3, K 4, M 5.

   | cls | color | radius (sim) | habitable orbit H |
   | --- | --- | --- | --- |
   | O | #9db4ff | 1500 | 12000 |
   | B | #aabfff | 1300 | 10000 |
   | A | #cad7ff | 1100 | 8000 |
   | F | #f8f7ff | 1000 | 6500 |
   | G | #fff4ea | 900 | 5500 |
   | K | #ffd2a1 | 800 | 4500 |
   | M | #ffb36b | 650 | 3500 |
   | wd | #e6f0ff | 250 | 3200 |
   | ns | #c8e8ff | 120 | 3000 |

6. **Natural bodies (stream `('gal',g,'bodies',s)`).**
   - `n = clamp(round(5 + gauss·1.6 + mod), 2, 9)` with mod: O and B −1; wd and ns −2; M −0.5; G and K +0.5.
   - Orbit of primary i (0..n−1): `3000 + 13000·(i + range(0.15,0.85))/n`.
   - Angle: `next()·2π`.
   - Zone: inner if orbit < 0.75H, habitable up to 1.5H, outer beyond.
   - Kind weights:
     - inner: lava 35, barren 30, toxic 20, desert 15.
     - habitable: terran 22, ocean 16, jungle 14, desert 14, tundra 10, gasgiant 10, barren 8, toxic 6.
     - outer: gasgiant 40, ice 30, barren 15, tundra 10, toxic 5.
     - wd/ns stars use the inner table for both inner and habitable orbits.
   - Radius: gasgiant `range(700,900)`; lava, barren, ice `range(300,520)`; all others `range(420,650)`.
   - Rings: gasgiant 45 %, ice 10 %, others 3 %. `r0 = 1.4·radius`, `r1 = radius·range(1.9,2.4)`, `color = mixHex(palette.c, '#b8a890', 0.6)`. Without rings, `rings = null`.
   - Primaries have `parent = −1`.
   - Moons: after the primaries, every gasgiant, in index order and while the total is < 9, gets a moon with p 0.35.
     - Moon kind: barren 40, ice 30, toxic 15, terran 10 (habitable zone only, otherwise barren), lava 5.
     - Moon values: `orbit = parent.orbit`, `angle = parent.angle + 2600/parent.orbit`, `radius = range(300,420)`, `parent = parent index`.
   - `seed = ST.rng.seedOf(seed,'body',g,s,i)`. `name = ST.names.body(rng, systemName, i)`.
7. **Belt (40 %, same stream).**
   - Orbits are sorted together with the bounds 3000 and 18000. Take the widest gap G between neighbours. If G ≥ 1200: `c` = gap middle, `w = min(1800, G/2)`. Otherwise `c = min(18000, maxOrbit + 1600)` and `w = 1200`.
   - `belt = { r0: c − w/2, r1: c + w/2 }`.
8. **Dockable sites (stream `('gal',g,'docks',s)`).**
   - k is drawn with 1: 20 %, 2: 35 %, 3: 30 %, 4: 15 %. Gate systems use `k = max(k, 2)`.
   - Site candidates with weights:
     - every non-gasgiant body: terran 10, ocean 7, jungle 6, desert 5, tundra 4, ice 3, barren 2, toxic 1.5, lava 1;
     - one station per gasgiant: weight 4;
     - one asteroid base if there is a belt: weight 3;
     - one free station: weight 2.
   - Pick `min(k, candidates)` sites without replacement (`weighted`, then remove).
   - New artificial bodies are appended after the natural ones:
     - station at a gasgiant: `orbit = gg.orbit`, `angle = gg.angle − 2200/gg.orbit`, `parent = gg index`, radius 90;
     - free station: `orbit = range(3500,15000)`, `angle = next()·2π`, radius 90, parent −1;
     - asteroid base: `orbit = (r0+r1)/2`, `angle = next()·2π`, radius 140, parent −1.
   - Artificial bodies have kind `'station'`/`'asteroid'`, `rings: null` and the name `ST.names.station(rng, systemName)`.
   - Total bodies: 2–9 natural plus 0–4 artificial. Every system has ≥ 1 dockable.

Uses: `ST.rng.stream`, `ST.rng.seedOf`, `ST.util.clamp`, `ST.util.dist`, `ST.util.mixHex`, `ST.names.body`, `ST.names.station` (WP-B internal: `ST.galaxy.layout`, `ST.galaxy.stub`).

### ST.galaxyAttrs (galaxy-attrs.js)

Purpose: turns dock sites into Dockables and fills their attributes: tech, population, government, economy, services, system security and traffic, pirate havens, black markets and specialties. Internal to WP-B; no other work package calls it.

Public API
```js
ST.galaxyAttrs = {
  KIND_ECON: { [bodyKind]: { [economyId]: weight } },   // rule 13 table; keys ⊆ ST.goods.ECONOMIES
  GOV_WEIGHTS: { [archetype|'unowned']: { [governmentId]: weight } },   // rule 12 table
  dockables(seed, galaxy, depth) → void,      // stage 6: rule 16, then rules 10–14 (no specialties)
  security(seed, galaxy, depth) → void,       // stage 7: rule 15
  applyHaven(galaxy, dock, clanKey) → void,   // rule 17; called by ST.factions.buildClans
  blackMarkets(seed, galaxy) → void           // stage 9: rule 18, then specialties (rule 14)
};
// Dockable as created in stage 6:
// { id: body.id, systemId, name, kind, tech, government, economy, pop, clan: null,
//   services: { shipyard, outfitter, cantina, admin, blackMarket: false }, specialties: [] }
```

Rules
10. **Tech.**
    - `T = 4.2 + techBias + kindMod + ownerMod + archMod + gauss·1.1`; `tech = clamp(round(T),0,9)`.
    - kindMod: terran +0.8, ocean +0.4, jungle 0, desert 0, tundra −0.3, ice −0.6, barren −0.8, toxic −0.8, lava −1, station +0.6, asteroid −0.5.
    - ownerMod: owned systems `max(−0.5, 2.2 − 0.55·depth)`, where depth = territory steps from the capital (0 at the capital); unowned −1.2.
    - archMod (owner archetype): technocracy +0.8, republic +0.3, syndicate +0.3, league +0.2, empire +0.2, union 0, theocracy −0.3, nomads −0.6, clans −0.8.
    - Capital docks (the best dock site of a capital system, see factions rule 2): `tech = max(tech, 6)`, admin true.
11. **Population.**
    - `pop = clamp(round(2 + 0.55·tech + kindPop + gauss·1.2), 0, 10)`.
    - kindPop: city +3, terran +2, ocean +1.5, jungle +1, desert +0.5, tundra 0, ice −0.5, barren −1, toxic −1, station −1, lava −1.5, asteroid −1.5.
    - City rule: a terran, ocean, jungle or desert dockable with `pop ≥ 8 && tech ≥ 7` becomes a city with p 0.6. Both body.kind and dock.kind are set to 'city' and pop is recomputed with the city mod.
    - `dock.kind` = the body kind.
12. **Government.**
    - Weights by owner archetype (`GOV_WEIGHTS`; columns democracy, corporate, monarchy, theocracy, military, commune, anarchy):

      | owner | democracy | corporate | monarchy | theocracy | military | commune | anarchy |
      | --- | --- | --- | --- | --- | --- | --- | --- |
      | league | 40 | 30 | 5 | 5 | 5 | 10 | 5 |
      | empire | 5 | 15 | 50 | 10 | 20 | 0 | 0 |
      | republic | 55 | 20 | 5 | 5 | 5 | 10 | 0 |
      | technocracy | 25 | 45 | 5 | 0 | 10 | 15 | 0 |
      | theocracy | 5 | 10 | 15 | 60 | 10 | 0 | 0 |
      | syndicate | 10 | 55 | 5 | 0 | 5 | 5 | 20 |
      | union | 25 | 15 | 0 | 5 | 10 | 45 | 0 |
      | nomads | 20 | 10 | 15 | 5 | 10 | 20 | 20 |
      | clans | 0 | 5 | 35 | 5 | 40 | 0 | 15 |
      | unowned | 10 | 15 | 10 | 0 | 5 | 20 | 40 |

    - Capital docks get the row's top government.
    - `'pirate'` only comes from rule 17.
13. **Economy.** Ids are exactly `ST.goods.ECONOMIES`.
    - Base weights by kind (`KIND_ECON`). `frontier` and `pirate_haven` are not in the table: frontier comes from the formula below and pirate_haven only from rule 17.

      | kind | agri | mining | industrial | refinery | hightech | tourism | military | research | trade_hub |
      | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
      | terran | 4 | .5 | 2 | .5 | 1 | 1 | .5 | .5 | 1 |
      | ocean | 3 | 0 | 1 | 1 | .5 | 2.5 | .3 | 1 | .5 |
      | jungle | 4 | .5 | .5 | .5 | .3 | 1.5 | .3 | 1.5 | .3 |
      | desert | .8 | 2.5 | 1.5 | 1.5 | .5 | .5 | .8 | .5 | .5 |
      | tundra | 1.2 | 2 | 1.5 | .5 | .5 | .3 | .8 | .8 | .3 |
      | ice | .2 | 2.5 | .8 | 2 | .5 | .3 | .5 | 1.5 | .3 |
      | barren | 0 | 4 | 1.5 | 1 | .5 | 0 | 1 | .8 | .3 |
      | toxic | 0 | 2 | 1 | 3 | .5 | 0 | .3 | 1 | .2 |
      | lava | 0 | 3.5 | 1 | 2.5 | .3 | 0 | .3 | .8 | 0 |
      | city | 0 | 0 | 3 | .5 | 4 | 1.5 | 1 | 1.5 | 3 |
      | station | 0 | .5 | 1.5 | 2 | 2 | .3 | 1 | 1.5 | 3 |
      | asteroid | 0 | 6 | 1 | 1.5 | .3 | 0 | .5 | .5 | .5 |

    - Modifiers, applied in order:
      - tech < 3: industrial ×0.3, refinery ×0.6, hightech ×0, research ×0.
      - tech ≥ 7: hightech ×2, research ×1.5, agri ×0.6.
      - pop < 4: tourism ×0.
      - Station whose parent is a gasgiant: refinery ×2.5.
      - Government military: military ×3. Capital: military +2 and trade_hub +1.5.
      - Gate system: trade_hub +4.
      - Owner league or syndicate: trade_hub ×1.5. Owner technocracy: hightech ×1.6, research ×2.
    - frontier weight = (owned ? 0.3 : 4) + (tech ≤ 3 ? 1.5 : 0) + (pop ≤ 3 ? 1 : 0).
    - The pick is `weighted` over the ids in `ST.goods.ECONOMIES` order, with pirate_haven at weight 0.
    - Load-time assertion: every key of every `KIND_ECON` row, and `'frontier'` and `'pirate_haven'`, are members of `ST.goods.ECONOMIES`. Otherwise galaxy-attrs.js throws `Error('startrader: unknown economy id <id>')`.
14. **Services.**
    - `shipyard = tech≥7 ? 3 : tech≥5 ? 2 : tech≥3 ? 1 : 0`. Then +1 if the economy is military or trade_hub, −1 if frontier, clamp 0..3. A shipyard of 0 becomes 1 with p 0.25 when pop ≥ 4.
    - `outfitter = shipyard`, +1 if hightech, military or industrial, clamp 0..3. Minimum 1 when tech ≥ 2.
    - `cantina = next() < 0.9 || capital`.
    - `admin = owned by a major` (owner0[s] ≥ 0).
    - `specialties` (stage 9, after rule 18): the count is 0 (50 %), 1 (38 %) or 2 (12 %). Commodity weight = `ST.goods.get(c).prod[dock.economy] || 0`, and only `techMin ≤ tech`. Illegal goods count only when blackMarket is set. No duplicate commodities. If every weight is 0, the count drops to 0.
    - Specialty: `localName = ST.names.specialty(rng, c, dock.name)`, `bonus = round(100·range(0.15,0.45))/100`.
15. **Security0 and traffic0 (per system).**
    - Owned: `sec = 2.2 + 1.6·ethos.law + (capital?1:0) + 0.4·(meanTech − 4.5)/1.5 − 0.35·depth − 2·dangerBias + gauss·0.5`. Here ethos.law is the owner's value on the −1..1 scale.
    - Unowned: `sec = 0.8 − dangerBias + gauss·0.6`.
    - `security0 = clamp(round(sec), 0, 5)`.
    - `traffic0 = clamp(round(0.25·maxPop + 0.3·k + gate + hub + capital − 0.5 + gauss·0.5), 0, 5)`. gate, hub and capital are 0/1; hub means any dock with economy `'trade_hub'`.
16. **Unique names (stream `('gal',g,'uname',s)`).**
    - `dock.name = body.name`. Dockable names are unique in a galaxy, checked in system order, then body order.
    - A duplicate is regenerated up to 5× with `ST.names.body` (natural) or `ST.names.station` (artificial). If it still duplicates, it gets the suffix ' Station' (natural) or ' II' (artificial); then ' III' and so on while it still duplicates.
    - The body name follows the dock name.
17. **Pirate havens.** The havens are picked by ST.factions rule 9. `applyHaven(galaxy, dock, clanKey)` sets:
    - `clan = clanKey` (for example 'g3-c0'), `government 'pirate'`, `economy 'pirate_haven'`;
    - `cantina true`, `admin false`, `blackMarket true`;
    - `shipyard = max(1, shipyard)`, `outfitter = max(1, outfitter)`;
    - its system gets `security0 = max(0, security0 − 1)`, at most once per system.
    - Every other dock keeps `clan: null`. Invariant: `dock.clan !== null` ⇔ `dock.economy === 'pirate_haven'` ⇔ `dock.government === 'pirate'`.
18. **Black market.**
    - Always true for anarchy and pirate governments.
    - Otherwise p = monarchy 0.15, corporate 0.20, theocracy 0.12, military 0.10, commune 0.10, democracy 0.06, plus 0.10 if security0 ≤ 1.

Uses: `ST.rng.stream`, `ST.util.clamp`, `ST.names.body`, `ST.names.station`, `ST.names.specialty`, `ST.goods.LIST`, `ST.goods.get`, `ST.goods.ECONOMIES`.

### ST.routes (galaxy-routes.js)

Purpose: the jump rules inside a galaxy (range, fuel, hyperlanes), the route planner, the gate lookups and the gate fee.

Public API
```js
ST.routes = {
  LANE_FUEL_DIST: 60,
  TERRITORY_RANGE: 120,
  mst(galaxy) → [s, s][],                        // Prim's MST on galaxy.systems; pairs (lo, hi), sorted
  adjacency(galaxy) → s[][],                     // territory graph: lanes ∪ pairs ≤ 120 gu; lists sorted ascending
  distance(galaxy, a, b) → number,               // Euclidean gu, unrounded
  jumpDays(distance) → number,                   // 1 + distance/40
  check(galaxy, a, b, shipStats, fuel) → JumpCheck,
  neighbors(galaxy, s, shipStats) → Hop[],
  plan(galaxy, from, to, shipStats, opts?) → Route,   // opts { avoid: s[] }
  gateOf(galaxy, s) → { s, toG, toS, angle } | null,
  gateFee(seed, g, toG) → integer credits
};
JumpCheck = { ok, reason: null|'same'|'range'|'fuel', distance, fuel, days, lane }
Hop       = { from, to, distance, fuel, days, lane }
Route     = { ok, path: s[], hops: Hop[], jumps, fuel, days }
// shipStats: only shipStats.range (gu) and shipStats.fuelRate (fuel per gu) are read; null means range 0 (lanes only)
```

Rules
1. **`mst`.**
   - Prim from s = 0. Each step adds the edge with the smallest squared distance; ties go to the lower (inner s, outer s).
   - Exactly n−1 lanes. The lane graph is connected.
2. **Lane jumps.**
   - Allowed regardless of range.
   - `fuel = fuelRate · min(distance, LANE_FUEL_DIST)`.
   - `days = jumpDays(distance)`, using the real distance.
3. **Free jumps.**
   - Allowed when `distance ≤ range + 1e-9`.
   - `fuel = fuelRate · distance`.
   - If a pair is both a lane and in range, use the cheaper fuel, flagged `lane: true` when the lane formula is cheaper or equal.
4. **Fuel rounding.** Fuel values are rounded up to 0.01: `ceil(x·100)/100`.
5. **`check` reasons.**
   - `'same'` when a === b.
   - `'range'` when there is no lane and distance > range.
   - `'fuel'` when `fuel < need − 1e-9`.
   - Otherwise ok. The fields distance, fuel and days are always filled.
6. **`neighbors`.** Returns lane neighbours plus every system within range, sorted by distance then s. Uses a cell grid of size 110 gu cached per galaxy.
7. **`plan`.**
   - Dijkstra over `neighbors`, minimising the cost tuple (jumps, fuel) lexicographically. Ties go to the smaller predecessor s.
   - from === to → `{ ok:true, path:[from], hops:[], jumps:0, fuel:0, days:0 }`.
   - `avoid` systems may be the destination but are never intermediate nodes. If nothing is reachable → `{ ok:false, path:[], hops:[], jumps:0, fuel:0, days:0 }`.
   - Without `avoid` a route always exists (lanes).
   - The planner ignores the current tank. With WP-A's invariant (see Requests) every single hop fits a full tank.
8. **`adjacency`** is used for territories, fronts and borders: lanes ∪ {(a,b) : distance ≤ 120}.
9. **`gateOf`** reads `galaxy.gates`.
10. **`gateFee`.**
    - `u = ST.rng.stream(seed,'gatefee',min(g,toG),max(g,toG)).next()`.
    - `fee = round10(500·(1 + 0.5·stub(toG).dangerBias)·(0.8 + 0.4u))`, where `round10` rounds to the nearest 10.
    - Range 400–900. The fee only depends on the direction through the target's dangerBias. A gate pass is applied by ST.player, not here.
11. **Caches.** Grid, adjacency and lane sets are kept in a Map keyed by the galaxy object, capped at 3 entries (LRU), and cleared by `ST.galaxy.clearCache`.
12. **Performance.** `plan` across a 110-system galaxy takes < 2 ms. `neighbors` takes < 0.1 ms after the first call.

Uses: `ST.galaxy.stub`, `ST.rng.stream`, `ST.util.dist`.

### ST.factions (factions.js)

Purpose: generates the major factions (archetype, ethos, colours, emblem, capital, initial territory) and the pirate clans with their havens. Provides livery and emblem lookups.

Public API
```js
ST.factions = {
  ARCHETYPES: ['league','empire','republic','technocracy','theocracy','syndicate','union','nomads','clans'],
  ETHOS: { league:{law:.4,war:-.2,open:.7}, empire:{law:.7,war:.6,open:-.3}, republic:{law:.5,war:-.1,open:.5},
           technocracy:{law:.6,war:0,open:.2}, theocracy:{law:.8,war:.3,open:-.6}, syndicate:{law:-.3,war:.1,open:.6},
           union:{law:.3,war:.2,open:0}, nomads:{law:-.2,war:.2,open:.3}, clans:{law:-.4,war:.7,open:-.4} },
                                                 // every axis on the −1..1 scale
  list(seed, g) → Faction[],                     // majors (index order) then clans
  get(seed, factionKey) → Faction | null,        // 'g3-f1' / 'g3-c0'; invalid → null
  livery(faction) → { a, b, glow },
  emblem(faction) → { sheet, frame, tint },      // sheet 'emblem-'+(1+floor(i/6)), frame i%6, tint
  contrast(hexA, hexB) → number,                 // cdist
  build(seed, galaxy) → { depth: number[] },     // internal stage 5; sets galaxy.factions, galaxy.owner0
  buildClans(seed, galaxy) → void                // internal stage 8; sets galaxy.clans and the haven docks
};
// Faction (0.7): ethos axes in −1..1 (2 decimals).
// Clans have kind 'clan', archetype 'pirate', ethos {law:-0.9, war:0.8, open:0.1}, capital = system of the first haven,
// plus  havens: dockId[]  (clans only; first entry = the first haven).  Majors have  havens: [].
```

Rules (stream `('gal',g,'fac')` unless stated otherwise)
1. **Count.**
   - `m` drawn with 4: 25, 5: 35, 6: 25, 7: 15, capped at `floor(n/12)`.
   - Archetypes are drawn without replacement with weights empire 1.2, republic 1.2, league 1, technocracy 1, union 1, theocracy 0.9, syndicate 0.9, nomads 0.8, clans 0.8.
   - `ethos = ETHOS[arch] + gauss·0.15` per axis, clamped to −1..1 and rounded to 0.01.
   - `{ name, short } = ST.names.faction(rng, arch)`.
   - `key = 'g'+g+'-f'+index`.
2. **Capitals.**
   - Candidates: non-gate systems with a planet-kind dock site (not station or asteroid). Score `= best site weight + 0.5·k`.
   - The first capital is the argmax of `score + 2·next()`. Each further capital maximises `minDistToCapitals·(0.6 + 0.4·score/maxScore)`.
   - Constraints: Euclidean distance ≥ `Dmin = 0.30·sqrt(1e6·0.6/m)` and ≥ 3 hops in `adjacency`. Dmin relaxes ×0.85 per failure down to a floor of 150 gu; if that still fails, set m −= 1 and restart capitals.
   - The capital dock is the capital system's planet-kind dock site with the highest site weight (ties: lower body index). Tech floor and admin are applied in galaxy rule 10.
3. **Territory.**
   - `claimShare = range(0.75, 0.90)`.
   - Faction weight `w_i = range(0.7,1.3)·size_arch`, with size_arch: empire 1.3, republic 1.1, league 1.1, technocracy 1.0, union 1.0, theocracy 0.9, syndicate 0.9, nomads 0.8, clans 0.8.
   - `target_i = max(4, round(claimShare·n·w_i/Σw))`.
   - Growth: a multi-source priority queue over `adjacency`. Edge cost `= distance·(0.8 + 0.4·seedOf(seed,'terr',g,lo,hi)/2^32)`.
   - Pop the cheapest `(cost, faction, s)`. Claim s if it is unowned and `count_f < target_f`, then set `depth = parentDepth + 1` and push its neighbours.
   - Ties go to the lower cost, then the lower faction, then the lower s.
   - If unclaimed > 25 % after the queue empties: `target ×= 1.1` and resume from all borders, at most 5 rounds.
   - Invariants: unclaimed share 10–25 % (asserted). Each territory is connected in `adjacency`, and each capital is owned by its faction with depth 0. Unowned systems get depth −1.
4. **Hue slots.**
   - `h0 = next()·360`. `slot_j = (h0 + j·360/m) mod 360`.
   - Factions are assigned in index order. Each takes the free slot with the largest minimal hue distance to already assigned neighbours (neighbours = factions sharing an adjacency edge in owner0); ties go to the lowest j.
   - `hue = slot + range(−8, 8)`.
5. **Livery A/B.**
   - `A = hsl(hue, range(.62,.78), range(.46,.58))`.
   - B style: light 50 % `hsl(hue+range(-20,20), .25, .84)`; dark 30 % `hsl(hue+150, .45, .22)`; split 20 % `hsl(hue+180, .70, .60)`.
   - Repair: while `cdist(A,B) < 180`, set B lightness to 0.90 if A's lightness is < 0.5, otherwise 0.15. This succeeds within 1 step for the given ranges (asserted).
   - `glow = hsl(hue+20, 1, .65)`.
6. **Neighbour contrast.**
   - For every neighbour pair (i < j) with `cdist(A_i, A_j) < 120`: change A_j's lightness by −0.14 if A_i is lighter, otherwise +0.14; then try again with ±0.24; then rotate A_j's hue by +180/m.
   - Invariants (tested): `cdist(A,B) ≥ 180` within a faction, `cdist(A_i,A_j) ≥ 120` for neighbours, `≥ 60` for any two majors.
7. **Emblems.**
   - Majors: `shuffle([0..19])`, first m.
   - Clans: `shuffle([20..23])`, first c.
   - `emblem(f) = { sheet:'emblem-'+(1+floor(e/6)), frame:e%6, tint: f.kind==='major' ? f.colors.a : f.colors.b }`.
8. **Clan count and colours (stream `('gal',g,'clans')`).**
   - c drawn with 1: 35, 2: 45, 3: 20, capped at the number of haven sites. START_G always has ≥ 1.
   - `{ name, short } = ST.names.clan(rng)`.
   - `A = hsl(next()·360, .15, .18)`, `B = hsl(pick([0, 12, 28, 95, 280]), .90, .50)`, `glow = hsl(B's hue, 1, .6)`. Repair as in rule 5.
9. **Havens.**
   - Candidate dockables: in systems with `security0 ≤ 1` (owned or unowned), not capitals and not gate systems. If fewer than c are found, relax to `security0 ≤ 2`, then to any non-capital system.
   - Each clan takes 1–3 havens, with the count drawn as 1: 40, 2: 40, 3: 20.
   - The first haven is the candidate farthest from every capital and from earlier clans' havens.
   - Further havens: candidates within 250 gu of the clan's first haven, in distinct systems. Kind weights: asteroid and station 3, barren and toxic 2, others 1.
   - Every chosen dock gets `ST.galaxyAttrs.applyHaven(galaxy, dock, clan.key)`, and its id is pushed to `clan.havens` in pick order. A dock is a haven of at most one clan.
   - Each clan has ≥ 1 haven (invariant). Clan `capital` = system of the first haven.
10. **`get`** parses the key and validates g and the index. Clans have `key 'g'+g+'-c'+i` and `index i`. `get(seed, dock.clan)` returns the clan for every haven dock.

Uses: `ST.galaxy.galaxy`, `ST.galaxy.stub`, `ST.routes.adjacency`, `ST.routes.distance`, `ST.rng.stream`, `ST.rng.seedOf`, `ST.util.hex`, `ST.util.rgb`, `ST.util.clamp`, `ST.names.faction`, `ST.names.clan` (WP-B internal: `ST.galaxyAttrs.applyHaven`).

### ST.diplomacy (diplomacy.js)

Purpose: the per-galaxy relations simulation in 10-day epochs. It owns current system ownership, wars, pacts and truces, derives dynamic security and traffic, emits news and applies player nudges.

Public API
```js
ST.diplomacy = {
  EPOCH_DAYS: 10,
  init(seed, g) → DiploState,
  advance(seed, state, toDay) → NewsItem[],      // processes every epoch e with 10·e ≤ toDay; oldest first
  relation(state, a, b) → number,                // a, b: major index or factionKey
  stance(state, a, b) → 'war'|'hostile'|'neutral'|'friendly'|'allied',
  ownerOf(state, s) → major index | -1,
  ownerKey(seed, state, s) → factionKey | null,  // current major owner of system s (never a clan key)
  atWar(state, a, b) → boolean,
  enemiesOf(state, a) → major index[],           // ascending
  allies(state, a) → major index[],              // ascending
  borders(seed, state) → { a, b, count }[],      // major pairs sharing adjacency edges
  security(seed, state, s) → 0..5,
  traffic(seed, state, s) → 0..5,
  nudge(state, a, b, delta) → number,            // new relation after clamps
  deed(state, kind, a, b) → number,              // applied delta
  frontline(seed, state, s) → { a, b, since } | null
};
// DiploState (0.7) extended:
DiploState = { g, epoch, relations: number[m][m], owners: number[n], wars: { a, b, since, exhaustion }[],
               lastNewsId, pacts: { a, b, kind: 'trade'|'alliance', since }[], truces: { a, b, until }[],
               nudged: { ['a-b']: number } }    // a < b; reset at every epoch
```

Rules
1. **`init`.**
   - Starts with `epoch: 0`, `owners = owner0` copied, `wars/pacts/truces = []`, `lastNewsId: 0`, `nudged: {}`.
   - Diagonal relation = 100.
   - `affinity(a,b) = 10 − 25·|law_a − law_b| + 15·(open_a+open_b)/2 − 15·max(0,(war_a+war_b)/2) − (border ? 10 : 0)`. The ethos values are on the −1..1 scale, and border is computed on the current owners.
   - `R0 = clamp(round1(affinity + gauss·12), −55, 55)`, stream `('diplo',g,0)`. Symmetric.
2. **Epoch e.**
   - Steps run in this order, each with its own stream `ST.rng.stream(seed,'diplo',g,e,step)`, where step = 'drift','incident','pact','alliance','war','front','exhaust','claim'.
   - Pairs are iterated as (a<b) ascending. News day = 10e.
   - At the end every relation is `round1`, `nudged = {}` and `state.epoch = e`.
3. **Drift.**
   - For non-war pairs: `target = affinity + (trade pact ? 10 : 0) + (alliance ? 60 : 0)`, capped at 70.
   - `R += 0.15·(target − R) + gauss·4`.
4. **Incidents.**
   - For bordering non-war pairs: `p = 0.12 + 0.10·max(0,(war_a+war_b)/2) − (pact ? 0.05 : 0)`.
   - On a hit: `R −= range(8,18)`, news `diplo.incident` with a random shared border system.
   - At most 2 incidents per epoch: the order is shuffled, then the first two hits count.
5. **Trade pacts.**
   - New pact: no pact yet, `R ≥ 25` and `open_a, open_b > −0.2`, p 0.15. Effect `R += 6`, news `diplo.pact`.
   - A trade pact with `R < 5` ends with news `diplo.pactEnd`.
6. **Alliances.**
   - Conditions: a trade pact aged ≥ 3 epochs, `R ≥ 55`, p 0.12. Each faction has ≤ 2 allies. The alliance component (connected via alliances) must stay ≤ m−2 factions. Not at war with each other's allies.
   - The trade pact is replaced by kind 'alliance', `R = max(R, 60)`, news `diplo.alliance`.
   - An alliance with `R < 45` ends with news `diplo.allianceEnd` and gets no new trade pact.
7. **War.**
   - Candidates: bordering pairs, not allied, no truce, `R ≤ −50`, `e ≥ 3`, current wars < `floor(m/2)`, each side < 2 wars, and after the declaration ≥ 1 major is still at peace with everyone.
   - `p = 0.08 + 0.22·max(0, max(war_a, war_b))`.
   - The aggressor is the higher war ethos (ties: lower index).
   - Effect: `R = min(R, −65)`; `wars.push({ a: aggressor, b: defender, since: e, exhaustion: 0 })`; trade pact removed; every ally of the defender gets `R(ally, aggressor) −= 10`. News `diplo.war`.
   - At most 1 declaration per epoch.
8. **Front.** For each war, 2 attempts:
   - Strength: `S_x = count_x·(1 + 0.3·war_x)·(1 − exhaustion/200) + (owns capital ? 5 : 0)`, `adv = (S_a − S_b)/(S_a + S_b)`.
   - The attacker is a with probability `clamp(0.5 + 0.6·adv, 0.15, 0.85)`.
   - Targets: defender systems adjacent to attacker systems, excluding the defender's capital. Skip the attempt if the defender count ≤ `floor_d = max(3, ceil(0.4·initial_d))` or the attacker count ≥ `ceil_a = min(ceil(1.6·initial_a), floor(0.45·n))`.
   - The target is a pick from the list sorted by s. It flips with p 0.40, giving news `diplo.front`.
   - `initial_x` = the owner0 count.
9. **Exhaustion.**
   - `exhaustion += 7 + 3·flipsThisEpoch`.
   - Ceasefire with `p = (exh − 35)/100` when exh ≥ 35. Forced when exh ≥ 100 or `e − since ≥ 15`.
   - Effect: war removed, `R = −45`, `truces.push({a, b, until: e + 8})`, news `diplo.ceasefire`. Conquests stay.
   - Expired truces are dropped.
10. **Claim.**
    - Every major not at war, with `count < ceil_a`, may claim one adjacent unowned system with p 0.06 while `unowned > ceil(0.10·n)`. News `diplo.claim`.
11. **Hard invariants, asserted after every epoch.**
    - `−100 ≤ R ≤ 100`, symmetric, diagonal 100.
    - R ≤ −60 if and only if the pair is in `wars`; R ≥ 60 if and only if it is an alliance. Non-war pairs are clamped ≥ −59 and non-allied pairs ≤ 59; war pairs are clamped ≤ −60.
    - Each capital is owned by its faction. No major owns > 45 % of systems. Every major owns ≥ 3 systems.
    - Concurrent wars ≤ floor(m/2), and ≥ 1 major is at peace. Every war lasts ≤ 15 epochs.
12. **News.**
    - At most 6 items per epoch. Overflow is dropped by priority: war > ceasefire > alliance > allianceEnd > front > pact > pactEnd > incident > claim.
    - `id = 'g'+g+'-d'+(++lastNewsId)`.
    - `kind ∈ {'diplo.incident','diplo.pact','diplo.pactEnd','diplo.alliance','diplo.allianceEnd','diplo.war','diplo.front','diplo.ceasefire','diplo.claim'}`.
    - `text = ST.util.text('startrader.news.diplo.'+suffix+'.'+v, params)` with variant `v = int(3)`, drawn from the step stream.
    - params:
      - `{ a, b }`: faction names (generated, not translated);
      - `aKey, bKey`: faction keys;
      - `sys`: system name (incident, front, claim);
      - `sysId`;
      - `days`: war length in days (ceasefire).
    - For front, a = new owner and b = old owner. For war, a = aggressor.
    - `art`: war → 'war', front → 'battle', ceasefire/alliance/pact → 'peace', others null.
13. **`advance`.**
    - Loops over epochs `state.epoch+1 … floor(toDay/10)`. Returns `[]` when there is nothing to do. Mutates only `state`.
    - When more than 40 items are produced, returns only the newest 40, still oldest first.
    - Deterministic: the same seed, g, initial state and toDay give a deep-equal state and news. Advancing in steps (e.g. to 300, then 1000) equals one call to 1000.
14. **`relation`, `stance`, `atWar` with clans.**
    - A clan key against a major gives relation −70, stance 'hostile' and `atWar` false. Clan against clan gives 0, 'neutral'.
    - Unknown refs (including `null`) give 0, 'neutral'.
    - Stance thresholds: allied ≥ 60, friendly ≥ 20, neutral > −20, hostile > −60, war ≤ −60.
15. **`security(seed, state, s)`.**
    - Start from security0, which already includes the haven reduction of galaxy rule 17.
    - Then −2 if `frontline` is set; otherwise −1 if the owner is at war.
    - Then −1 if `owners[s] ≠ owner0[s]` and owner ≥ 0 (occupied).
    - Then, if the system was owned in owner0 and is now unowned, cap at 1.
    - Clamp 0..5.
16. **`traffic(seed, state, s)`.**
    - Start from traffic0. Then: −2 if frontline, else −1 if the owner is at war; +1 if the owner has any trade pact or alliance.
    - Clamp 0..5.
17. **`frontline`.** s is owned by X, X is at war with Y, and s is adjacent to a Y system. Returns the war with the lowest enemy index, oriented so that `a = X`.
18. **`nudge`.** Applies delta symmetrically, then the clamps of rule 11. Returns the new R.
19. **`deed` kinds and deltas.**
    - `'marque_kill'` (the player holds a's marque and kills b's ship): −1.
    - `'privateer_done'` (a's contract against b completed): −2.
    - `'envoy_done'` (a courier or diplomatic mission from a to b): +2.
    - `'rescue'` (the player rescues b's ship in a's space): +1.
    - The sum per pair per epoch is capped at |5| via `nudged['lo-hi']`. Returns the delta actually applied.
    - Unknown kind, clan refs or a === b give 0.
    - These are diplomacy deed kinds, not crime ids; crimes stay in D's `ST.law` vocabulary.
20. **Performance.** Catching up 1 000 days (100 epochs) on a 110-system, 7-faction galaxy takes < 30 ms after the galaxy is cached. Per epoch only the precomputed adjacency and the owner counts are used.

Uses: `ST.galaxy.galaxy`, `ST.routes.adjacency`, `ST.factions.list`, `ST.rng.stream`, `ST.util.text`, `ST.util.clamp`.

### Texts

All WP-B keys go into `assets/startrader/i18n/en/b.json`, written by WP-B. UI work packages (F, G, H) build keys as `prefix + id` and add no keys of their own for these ids.

Economy labels are not WP-B keys. They are WP-A's `startrader.economy.<id>` (in `a.json`, one per `ST.goods.ECONOMIES` id, for example `startrader.economy.trade_hub` = "Trade hub" and `startrader.economy.pirate_haven` = "Pirate haven"). WP-B, F and H use that family only. No `startrader.econ.*` key exists.

| scheme | example | count |
| --- | --- | --- |
| `startrader.galaxy.shape.<shape>` | `startrader.galaxy.shape.spiral2` = "Two-arm spiral" | 7 |
| `startrader.star.<cls>` | `startrader.star.wd` = "White dwarf"; plus `startrader.star.binary` = "{cls} binary" | 10 |
| `startrader.body.<kind>` | `startrader.body.gasgiant` = "Gas giant" | 13 |
| `startrader.gov.<id>` | `startrader.gov.commune` = "Commune" | 8 |
| `startrader.archetype.<id>` (+ `pirate`) | `startrader.archetype.nomads` = "Nomad fleets" | 10 |
| `startrader.security.<0..5>` | `startrader.security.0` = "Lawless" | 6 |
| `startrader.traffic.<0..5>` | `startrader.traffic.5` = "Congested" | 6 |
| `startrader.stance.<id>` | `startrader.stance.allied` = "Allied" | 5 |
| `startrader.route.<reason>` | `startrader.route.range` = "Out of drive range"; `.fuel`, `.same`, `.lane` = "Hyperlane", `.none` = "No route" | 5 |
| `startrader.news.diplo.<suffix>.<0..2>` | `startrader.news.diplo.war.0` = "{a} declares war on {b}!" | 27 |
| `startrader.galaxy.unclaimed`, `.gate`, `.capital`, `.haven`, `.pop.<0..10>` | `startrader.galaxy.pop.7` = "~1 billion" | 15 |

The total is about 112 keys. Every TextRef emitted by WP-B uses only these keys and the params listed in ST.diplomacy rule 12.

### Tests

`scripts/test-startrader-universe.mjs` loads core through `loadCore()` and prints `PASS <name>` for each check:
- `universe-deterministic`: two calls with the seed "amber fox lantern" give deep-equal results; a different seed gives different names and positions.
- `universe-size`: 64 stubs; system sizes sum to between 4 900 and 6 000 over seeds A–E.
- `gate-graph-connected`: BFS reaches all 64 galaxies for seeds A–T.
- `gate-degree-2-4`: every galaxy has 2–4 links, for seeds A–T.
- `gate-symmetry`: for every gate {s,toG,toS}, galaxy toG has a gate with {s:toS, toG:g, toS:s}, checked on 8 galaxies.
- `layout-spacing`: n is in 60..110, all points lie in [30,970]², and the minimum spacing is ≥ 22 for all 7 shapes.
- `star-class-weights`: frequencies over 2 000 systems are within ±4 percentage points of the weights.
- `bodies-range`: 2–9 natural bodies; orbits strictly increasing for primaries and inside 3000..16000.
- `body-parent`: every `parent` is −1 or a valid index of a gasgiant in the same system; never null or undefined.
- `belt-share`: belt share over 2 000 systems is 0.36–0.44; belts do not overlap the body orbits.
- `dockables-1-4`: every system has 1–4 dockables; mean 2.2–2.6; gate systems have ≥ 2.
- `dock-ids`: ids follow `bodyId`, and `dock(seed,id)` and `body(seed,id)` round-trip.
- `dock-names-unique`: dockable names are unique within each of 8 galaxies.
- `systems-near`: `systemsNear` returns integer indexes, excludes s, is sorted by distance then s, and every entry is ≤ radius.
- `tech-distribution`: mean tech 3.8–5.4; tech values 0 and 9 occur over 8 galaxies.
- `tech-capital-correlation`: mean tech at capitals ≥ mean tech of unowned docks + 2.
- `tech-pop-correlation`: Pearson r(tech, pop) > 0.3.
- `economy-ids`: `ST.galaxy.ECONOMIES === ST.goods.ECONOMIES`, and it equals the 11 ids in the order given in the conventions. Every `KIND_ECON` key and every `dock.economy` over 8 galaxies is a member.
- `economy-goods-nonzero`: for every id in `ST.goods.ECONOMIES`, `Σ prod[id] > 0` and `Σ cons[id] > 0` over `ST.goods.LIST`; this explicitly includes trade_hub and pirate_haven.
- `vocab-b`: the source text of galaxy.js, galaxy-layout.js, galaxy-attrs.js, galaxy-routes.js, factions.js and diplomacy.js contains none of `'tradehub'`, `'piratehaven'`, `'haven'` (as a quoted literal), `startrader.econ.`.
- `economy-coverage`: all 11 economies and 8 governments occur over 8 galaxies.
- `security-owned-vs-unclaimed`: mean security0 of owned systems ≥ mean of unclaimed + 1.5.
- `factions-count`: 4–7 majors, each m ≤ floor(n/12); 1–3 clans; START_G has ≥ 1 clan.
- `faction-keys`: keys match `g<g>-f<i>` and `g<g>-c<i>`; `get` round-trips.
- `ethos-range`: every ethos axis of every major and clan lies in −1..1, with at most 2 decimals.
- `capitals-apart`: capitals are pairwise ≥ 150 gu apart and ≥ 3 adjacency hops apart.
- `territory-share`: unclaimed share is 10–25 % for 40 galaxies.
- `territory-connected`: each faction's owner0 set is connected and contains its capital.
- `livery-contrast`: cdist(A,B) ≥ 180 per faction; neighbours ≥ 120; any two majors ≥ 60.
- `emblems-distinct`: major emblems are distinct values in 0..19, clan emblems distinct values in 20..23; `emblem()` maps to the right sheet and frame.
- `havens`: every clan owns 1–3 haven docks with government 'pirate', economy 'pirate_haven', blackMarket set and `clan === clan.key`. `clan.havens` lists exactly those docks. None is in a capital or gate system.
- `dock-clan-key`: across 8 galaxies, `dock.clan` is null or a string for which `ST.factions.get(seed, dock.clan).kind === 'clan'`; `clan !== null` ⇔ economy 'pirate_haven'; −1 never appears.
- `lanes-mst`: n−1 lanes, connected, and the total length equals a brute-force Prim on 3 galaxies.
- `jump-check`: covers reasons same, range and fuel; lane fuel = fuelRate·min(d,60); `jumpDays(80) === 3`.
- `plan-optimal`: jumps are minimal (BFS over the same edge set) and fuel is minimal among routes with that number of jumps, on 50 random pairs.
- `plan-avoid`: avoided systems never appear as intermediate nodes.
- `gate-fee-range`: fees are in 400..900, multiples of 10, and stable across calls.
- `start-dock`: each of the 4 scenarios returns a valid dock id in START_G that matches its first filter for seeds A–J; the pirate dock has `clan === 'g27-c0'`, the other three have `clan === null`.
- `cache-limit`: generating 5 galaxies keeps ≤ 3 in cache; regenerating after eviction is deep-equal; `clearCache` works.
- `no-mutation`: galaxy objects are unchanged after the routes, factions and diplomacy calls.
- `diplo-init`: relations symmetric, within ±55, diagonal 100, owners equal owner0.
- `diplo-deterministic`: `advance` to 1 000 equals `advance` to 300 then 1 000, compared deep-equal for state and news.
- `diplo-invariants`: every invariant of rule 11 holds after each epoch, over 20 seeds × 3 galaxies × 2 000 days.
- `diplo-activity`: within 1 000 days ≥ 50 % of 60 galaxies see a war and ≥ 50 % see a ceasefire; no war lasts > 15 epochs.
- `diplo-news`: all news kinds and keys are among the listed ones; ≤ 6 news per epoch; ids are unique and increasing.
- `diplo-security-traffic`: frontline systems have security ≤ security0 − 2 (or 0); values stay within 0..5.
- `diplo-nudge-deed`: clamps hold; the per-epoch deed cap of |5| is respected; clan refs give 0.
- `text-keys`: every TextRef key emitted over 8 galaxies × 1 000 days exists in `en/b.json`, and every `startrader.economy.<id>` exists in `en/a.json`.
- `perf-galaxy`: cold `galaxy()` median < 40 ms (n = 110 forced via 8 galaxies).
- `perf-diplomacy`: 1 000-day catch-up < 30 ms.

### Risks

- Floating point and `Math.cos/sin/atan2` differences between engines could make layouts differ between Node and the browser. Mitigation: both run V8. Coordinates are rounded to 0.1 and relations to 0.1, and the determinism tests also run in the harness page.
- The repair loops (capitals, territory rounds, neighbour colours) could loop forever on degenerate layouts (a small cluster galaxy). Every loop has a fixed iteration cap and a final fallback; the tests cover 40+ galaxies of every shape.
- Galaxy generation calls back into WP-A's name generators, which may draw a variable number of random values. Each stage uses its own stream, so the drift stays local, but the statistics tests depend on ST.names being stable.
- Vocabulary drift: if WP-A renames or reorders `ST.goods.ECONOMIES`, B's tables silently miss weights. Mitigation: the load-time throw of galaxy rule 13, the identity alias, and the tests `economy-ids`, `economy-goods-nonzero` and `vocab-b`.
- The three-file split adds two entries to the loader and the test kit. If either list misses one file, `galaxy()` throws on first use (`ST.galaxyLayout` undefined) rather than at load. Mitigation: galaxy.js asserts in `galaxy()` that both helpers exist, and the error names the missing file.
- The diplomacy activity bands (wars happen, but not too often) rely on the incident and drift equilibrium. If WP-A's ethos jitter or the archetype mix changes, `diplo-activity` may need its constants revisited, not its rules.

### API additions

- `ST.galaxy.START_G`, `SHAPES`, `STAR_CLASSES`, `BODY_KINDS`, `GOVERNMENTS`: shared ids for UI, economy and texts.
- `ST.galaxy.ECONOMIES`: identity alias of `ST.goods.ECONOMIES`, so the two lists cannot drift.
- `ST.galaxy.stub(seed, g)`: cheap stub access for the gate fee and the universe map.
- `ST.galaxy.layout(seed, g)`: positions only; needed so that gate pairing works without full generation.
- `ST.galaxy.startDock(seed, scenario)`: start location per scenario for ST.world.create.
- `ST.galaxyLayout` (new file galaxy-layout.js) with `points`, `gateSystem`, `star`, `bodies`, `belt` and `docks`: internal to WP-B; galaxy.js would otherwise exceed 1 000 lines.
- `ST.galaxyAttrs` (new file galaxy-attrs.js) with `KIND_ECON`, `GOV_WEIGHTS`, `dockables`, `security`, `applyHaven` and `blackMarkets`: internal to WP-B, for the same reason.
- `ST.routes.LANE_FUEL_DIST`, `TERRITORY_RANGE`: constants.
- `ST.routes.mst(galaxy)`: lane builder called by galaxy.js during generation.
- `ST.routes.adjacency(galaxy)`: territory graph used by factions, diplomacy and the map borders.
- `ST.routes.plan(..., opts)`: optional `{ avoid }` parameter for war-zone avoidance in the map.
- `ST.factions.ARCHETYPES`, `ETHOS`, `contrast(a, b)`: shared data and the colour check.
- `ST.factions.build(seed, galaxy)`, `buildClans(seed, galaxy)`: generation stages invoked by galaxy.js.
- `ST.diplomacy.EPOCH_DAYS`, `allies(state, a)`, `borders(seed, state)`: used by the map overlays and events.
- `ST.diplomacy.deed(state, kind, a, b)`: the mapping from player deeds to relations, with a per-epoch cap.
- Shape extensions:
  - Galaxy: `techBias`, `dangerBias`;
  - gates: `angle`;
  - Body: `rings` = `{ r0, r1, color } | null`; `parent` = index or −1;
  - Dockable: `clan` = clan factionKey or null; `pop` magnitude semantics; `economy` ∈ `ST.goods.ECONOMIES`;
  - Faction: `havens: dockId[]` (clans; empty for majors); ethos axes on the −1..1 scale;
  - DiploState: `pacts`, `truces`, `nudged`;
  - NewsItem `kind` values prefixed `diplo.`.

### Requests to other work packages

- Coordinator / Part 0.4 and WP-M (`module-loader.js`): insert `galaxy-layout.js` and `galaxy-attrs.js` directly after `galaxy.js` and before `galaxy-routes.js`, both WP-B core.
- WP-A (`scripts/startrader-test-kit.mjs`): add the same two files to the CORE order of `loadCore()`.
- WP-A, `ST.goods.ECONOMIES`: must be exactly `['agri','mining','industrial','refinery','hightech','tourism','military','research','trade_hub','frontier','pirate_haven']`, frozen, defined in data-goods.js. Every id needs ≥ 1 commodity with `prod > 0` and ≥ 1 with `cons > 0`; B's `economy-goods-nonzero` test checks this.
- WP-A, texts: `startrader.economy.<id>` for all 11 ids in `a.json`. This is the only economy label family.
- WP-A, `scripts/test-startrader-core.mjs`: add `vocab-cross`. It reads the sources of all core files of WP-B..F and of `screens-*.js` and `map-view.js`, and fails on any quoted near-miss literal: `'tradehub'`, `'piratehaven'`, `'haven'`, `'hot'` used as a temper, `'refuse_scan'`, `'stolen_goods'`, or `startrader.econ.`. It also checks at run time that every temper id used by `ST.npc` is in `ST.species.TEMPERS` and every crime type passed to `ST.law` is a key of D's `CRIMES`.
- WP-A, `ST.names.faction(rng, archetype)` and `ST.names.clan(rng)`: must return `{ name, short }`, where short is 2–4 upper-case letters. WP-B stores both.
- WP-A, `ST.hulls`: invariant `fuel ≥ 2·range·fuelRate` and `range` in 60..220 gu, so that every planned hop, lanes included, fits a full tank.
- WP-C, `ST.economy`, `ST.npc`, `ST.events`:
  - use `'trade_hub'` and `'pirate_haven'` (A's ids), not `'tradehub'` or `'haven'`;
  - use the temper `'hothead'`;
  - restate ethos thresholds on −1..1. A 0..1 threshold t becomes `2t − 1`, for example open ≤ 0.25 → open ≤ −0.5 and law ≥ 0.75 → law ≥ 0.5.
- WP-C, `ST.ships.stats(shipState)`: must expose `range` (gu, after jump drives), `fuelRate` (fuel per gu) and `fuel` (capacity). ST.routes reads range and fuelRate.
- WP-C, `ST.world.enter` / `ST.world.advance`: call `ST.diplomacy.advance(seed, world.diplo[g], world.day)` for the current galaxy (init it on first entry) and pass the result to `ST.events.onDiplomacy`.
- WP-C/D (`ST.law`, `ST.missions`): call `ST.diplomacy.deed` with the kinds `marque_kill`, `privateer_done`, `envoy_done`, `rescue`. WP-C reports crimes with D's ids (`'hot_goods'`).
- WP-D (`ST.law`, `ST.missions`, `ST.dialogue`):
  - `dock.clan` is a clan factionKey or null, so `rep(world, dock.clan)` works directly for havens;
  - the faction of a non-haven dock is `ST.diplomacy.ownerKey(seed, state, s)`;
  - `systemsNear` returns indexes, so map them with `galaxy.systems[i]`;
  - restate ethos thresholds on −1..1 (see WP-C).
- WP-E (`ST.sim`, `ST.simTraffic`):
  - test `body.parent >= 0` for moons and gasgiant stations (−1 = none);
  - report the crime `'scan_refusal'`;
  - use `ST.diplomacy.security`, `traffic` and `frontline` for spawning (navy at fronts);
  - place gates at radius 9000 sim units at `gate.angle`.
- WP-F:
  - hub ownerKey for havens = `dock.clan`, otherwise `ST.diplomacy.ownerKey`;
  - `situationFor` keeps `'pirate_haven'`;
  - drop every `startrader.econ.*` use in favour of `startrader.economy.<id>`.
- WP-H: the economy colour table in `map-view.js` is keyed by `ST.goods.ECONOMIES` ids (`'trade_hub'`, `'pirate_haven'`); labels come from `startrader.economy.<id>`.
- WP-L: `portSituation` treats a port as pirate when `dock.clan !== null` (equivalently `dock.economy === 'pirate_haven'`).

### Review notes

- Finding 1 (blocker, economy ids): resolved. `ST.galaxy.ECONOMIES` is now the same array object as `ST.goods.ECONOMIES`. Galaxy rules 13, 14, 15 and 17 and the KIND_ECON table use `trade_hub` and `pirate_haven` literally, with a load-time assertion. `startrader.econ.*` is dropped in favour of A's `startrader.economy.<id>`. Requests ask C and H to switch ids and F to drop `econ.*`.
- Finding 2 (Dockable.clan, ethos, systemsNear, parent): resolved.
  - `Dockable.clan` is a clan factionKey or null (galaxy rule 17, test `dock-clan-key`), and clans gain `havens`.
  - The ethos scale is stated as −1..1 in the conventions, with the conversion `2t − 1`; requests ask C and D to restate their thresholds.
  - `systemsNear` stays `s[]`, documented as indexes, with a request to D.
  - `Body.parent` stays −1, documented as "test `>= 0`", with a request to E and the test `body-parent`.
- Finding 3 (hubs and havens trade nothing): resolved as in finding 1. The new test `economy-goods-nonzero` proves that every economy, trade_hub and pirate_haven included, has production and consumption in A's catalogue.
- Finding 4 (galaxy.js too large): resolved. The generator is split into galaxy.js (API, caches, universe, gate graph, stages, startDock), galaxy-layout.js (`ST.galaxyLayout`, rules 3–8) and galaxy-attrs.js (`ST.galaxyAttrs`, rules 10–18), with line caps in galaxy rule 23. Requests to the coordinator, M and A cover the loader table and the kit's CORE order.
- Finding 5 (blocker, economy, temper and crime ids):
  - The economy part is resolved as in finding 1.
  - WP-B emits no temper or crime ids (stated in the conventions and in diplomacy rule 19).
  - The temper (`'hothead'`) and crime (`'scan_refusal'`, `'hot_goods'`) corrections are placed as requests to C and E.
  - The cross-part test is split in two: B's own `vocab-b`/`economy-ids` checks, and a requested `vocab-cross` in A's core suite, which owns the vocabularies and runs over B–F.

## Part C — Ships, economy, events, NPCs, player, world and saves (WP-C)

Conventions for the whole part:
- A `dock` parameter takes a dockId string or a `Dockable`. It is normalised with `ST.galaxy.dock(world.seed, id)`. If the dock is unknown, the function returns `{ ok:false, reason:'no_market' }`, or `null` for queries.
- Every mutating operation returns an `OpResult = { ok: boolean, reason: string|null, ...extra }`. A failed operation changes nothing.
- Credits are integers. A unit price is rounded per unit, never per total.
- "Docked here" means `world.loc.dock === dockId`. Otherwise the reason is `'not_docked'`.
- Reason codes are fixed strings. The whole set is listed once, in the table under "Texts". Each one maps to the key `startrader.reason.<code>`. Consumers (F, G, H, J) compare against these exact codes. For example, the code is `'no_credits'`, never `'no_money'`.
- Shared constants are exported as `ST.<module>.K` (a frozen plain object), so tests and UIs read the same numbers.
- **Single source for catalogue numbers.** The following are owned by WP-A. C reads them at call time and never restates their values as its own constants: `ST.hulls.RULES`, `ST.equipment.RULES`, `ST.equipment.STAT_KEYS`, `ST.species.TEMPER_INFO`, `Hull.fit0`, `Hull.livery`, `Hull.sale`, `Hull.yardTier`, `ST.hulls.listPrice`, `Item.group` and `Item.max`. A value in parentheses below, such as "(A: 0.08)", is A's published number and appears only for reading. If A changes it, C follows without editing.
- **Law state** is read only as `ST.law.status(world, fk).state` (`'clean'|'offender'|'wanted'|'fugitive'`).
- **File splits** (each file stays below 1 000 lines). `economy-trade.js` loads right after `economy.js` and adds `quote, trade, haggle, legality, legalState` to `ST.economy` with `Object.assign`. `player-services.js` loads right after `player.js` and adds the stock lists, `buy*`/`sell*`, `repair`, `refuel`, `paint`, `loan`, `repay`, `insure`, `buyGatePass`, `buyCharter`, `shipOffer` and `emergencyFuel` to `ST.player`. `save-clamp.js` loads right before `save.js` and defines `ST.save.clamp`; `save.js` merges with `ST.save = Object.assign(ST.save || {}, {...})`. The coordinator adds the three files to the loader list, the kit CORE list and the guard lists in one edit. Estimated sizes: ships 550, economy 600, economy-trade 650, events 550, npc 350, player 500, player-services 700, world 700, save 450, save-clamp 600 lines.

### ST.ships (`ships.js`)

Owns ship state: the stats derived from the hull plus the fitted items (aggregated from A's stat vocabulary), the fitting rules (A's `group`/`max`), value, repair cost and cargo capacity. Also builds the default and NPC loadouts.

**Public API**
```js
// The ONE ShipStats shape. E, D, F, G, H and J read exactly these names.
ShipStats = {
  hull, size, radius, mass,                    // mass = hull.mass + Σ fitted item.mass
  hp, shield, shieldRegen, shieldDelay,        // max values; regen per second; delay in s after a hit
  energy, energyRegen,                         // max; per second
  speed, accel, turn, cruise,                  // units/s, units/s², rad/s, cruise multiplier
  cargo, hidden,                               // capacity units; hidden is part of cargo, not on top
  fuel, fuelRate, range,                       // tank units, fuel per distance unit, jump range 60..220
  scan, scanTier,                              // sensor range in sim units; 0..3 = highest fitted scanner tier
  scoop, repair,                               // fuel units/s scooped at a star (0 = none); hull points/s (0 = none)
  ecm, pd, tractor, cargoScoop, scanCargo,     // 'max' keys: numeric strength, 0 = not fitted
  boost, boostEnergy, cloak, cloakEnergy,      // boost/cloak strength; energy drain per second while active
  autodock, trade, escape,                     // 0/1 (or a tier) – docking computer, trade computer, escape pod
  ionDecay,                                    // ion points removed per second
  dps,                                         // sustained damage per second of primary + turret mounts
  mounts: [{ slot, index, item, weapon }],     // order: primary, secondary, turret; weapon = copy of Item.weapon
  ammoCap: { [itemId]: number },               // only items with weapon.ammo > 0
  // plus every further STAT_KEYS 'add' or 'max' key of A, passed through under its own name (rule 2h)
}
FitCheck  = { ok, reason }                     // reason: 'index'|'item'|'slot'|'max'|null
FitObject = { primary: (id|null)[], secondary: [...], turret: [...], utility: [...] }   // lengths = hull.slots

ST.ships = {
  K,                                           // { SPEED_CAP: 1.6, RANGE_MIN: 60, RANGE_MAX: 220, SCENARIO_EXTRAS, LOADOUT }
  create(hullId, opts) → ShipState,            // opts { name='', livery=null, fit='default'|'empty'|FitObject,
                                               //        scenario=null }; hp and fuel full, ammo full
  stats(shipState) → ShipStats,                // pure; cached by JSON key of hull+fit (module Map, max 64)
  canFit(shipState, slot, index, itemId) → FitCheck,   // itemId null = removal → ok for a valid index
  fit(shipState, slot, index, itemId) → { ok, reason, removed: itemId|null },   // mutates; clamps hp/fuel/ammo
  value(shipState) → int,                      // resale / trade-in value incl. items and ammo
  repairCost(shipState) → int,                 // base cost before dock modifiers
  cargoUsed(player, world?) → int,             // + ST.missions.reserved(world) when world is given
  cargoFree(player, world?) → int,
  defaultLivery(hullId) → { a, b, glow } | null,
  loadout(hullId, role, tier, rng) → FitObject,            // ADDITION (NPC fits for WP-E)
  hiddenSplit(player, isContraband) → { hidden: { [cid]: qty }, visible: { [cid]: qty } }   // ADDITION (WP-D scans)
};
```

**Rules**
1. **Aggregation.**
   - `ST.equipment.STAT_KEYS` assigns every stat key a mode `'add'|'mul'|'max'`. C accepts either form A publishes: `{ [key]: mode }` or `{ add: [], mul: [], max: [] }`.
   - Let `F` be the non-null fitted items in all four slot arrays, in the order primary, secondary, turret, utility (index ascending).
   - For each key k: `add` → `A[k] = Σ item.stats[k]` (default 0); `mul` → `A[k] = Π item.stats[k]` (default 1); `max` → `A[k] = max(0, item.stats[k]…)` (default 0).
   - A non-finite or missing value is neutral. Keys that are not in STAT_KEYS are ignored. Let `R = ST.hulls.RULES` and `Q = ST.equipment.RULES`.
2. **Formulas.** `round1`/`round3` round to 1 or 3 digits.
   - a. `hp = round((hull.hp + A.hp) × A.hpMul)`
     - `shield = round((hull.shield + A.shield) × A.shieldMul)`
     - `shieldRegen = round1(R.shieldRegen × shield × A.shieldRegenMul + A.shieldRegen)` (A: 0.08 of max per second)
     - `shieldDelay = R.shieldDelay` (A: 3)
   - b. `energy = round((hull.energy + A.energy) × A.energyMul)`
     - `energyRegen = round1(R.energyRegen × energy × A.energyRegenMul + A.energyRegen)`
   - c. Mass does not change speed.
     - `speed = round(min(K.SPEED_CAP × hull.speed, hull.speed × A.speedMul))`
     - `accel = round1(hull.accel × A.accelMul)`
     - `turn = round3(hull.turn × A.turnMul)`
     - `cruise = R.cruise` (A: 8)
   - d. `cargo = hull.cargo + A.cargo`. `hidden = min(cargo, hull.hidden + A.hidden)`. The hidden compartment's +4 and its max 2 come from A's item data.
   - e. `fuel = hull.fuel + A.fuel`, `fuelRate = round3(hull.fuelRate × A.fuelRateMul)`, `range = clamp(hull.range + A.range, 60, 220)`.
   - f. `scan = round((R.sensorBase + A.scan) × A.scanMul)` (A: sensorBase 6 000). `scanTier = clamp(max(item.tier for items with group 'scanner'), 0, 3)`, or 0 when no scanner is fitted.
   - g. `scoop = A.scoop`, `repair = A.repair`. The fields `ecm, pd, tractor, cargoScoop, scanCargo, boost, cloak, autodock, trade, escape` are the max aggregates `A[k]`.
     - `boostEnergy = boost > 0 ? Q.boostDrain : 0`
     - `cloakEnergy = cloak > 0 ? Q.cloakDrain : 0` (A: 30/s)
     - `ionDecay = round1(R.ionDecay + R.ionDecayHp × hp)` (requested from A: 8 + 0.01 × hp, see Requests)
   - h. Pass-through: every add or max key of STAT_KEYS that is not consumed above becomes `ShipStats[k] = A[k]`. Every mul key `<x>Mul` whose base `<x>` is a numeric ShipStats field not handled above multiplies that field last. No A key is ever dropped.
   - i. `dps = round1(Σ over primary and turret mounts of wdps)`, where `wdps = weapon.dmg × weapon.rate` for `kind 'bolt'` (rate = shots/s), `weapon.dmg` for `kind 'beam'` (dmg per second while firing), and 0 for missiles and mines.
   - j. `ammoCap[id] = weapon.ammo × (number of mounts carrying id)`, only when `weapon.ammo > 0`.
3. **canFit** checks, in this order:
   - `'index'`: index is not an integer in `0..hull.slots[slot]−1`.
   - `'item'`: unknown item id, or an item without a fittable slot (the service icons `gate_pass`, `paint_job` and `repair_kit` are not fittable).
   - `'slot'`: `item.slot !== slot`.
   - `'max'`: `count(fitted items with group === (item.group || item.id)) ≥ max`, with `max = item.max ?? (slot === 'utility' ? 1 : Infinity)`. The item being replaced at (slot, index) is not counted.
   - There are no other rules: no id-suffix grouping and no size rule. Hull restrictions, if any, are A's data via `max` or `slot`.
4. **fit** mutates in place:
   - `hp = min(hp, newStats.hp)` and `fuel = min(fuel, newStats.fuel)`.
   - `ammo[id]` is clamped to the new `ammoCap`; the key is deleted when the cap is 0.
   - A newly fitted ammo weapon starts with 0 ammo. Only `create` and `ST.player.buyItem` fill ammo (buyItem fills it at the ammo price, see player rule 13).
   - fit never checks cargo.
5. `value(s) = round(hull.price × 0.6 × (0.5 + 0.5 × hp / stats.hp)) + Σ_F round(item.price × 0.5) + Σ_id floor(ammo[id] × weapon.ammoPrice × 0.5)`. `hull.price` is the bare hull. `ST.hulls.listPrice` includes fit0.
6. `repairCost(s) = ceil((stats.hp − hp) × perHp)`, with `perHp = max(2, round(hull.price × 0.04 / hull.hp))`.
7. `cargoUsed(player, world) = Σ cargo[c].qty + (world ? ST.missions.reserved(world) : 0)`. `cargoFree = stats(ship).cargo − cargoUsed`. It may be negative after a capacity change; then every add is refused.
   - Every C caller (quote, addCargo, buyShip, buyItem, sellItem) passes `world`.
   - E's pod scooping calls `ST.player.addCargo`, which passes it too.
8. hiddenSplit: contraband entries are sorted by `ST.goods.get(c).base` descending (ties broken by id). They fill `stats.hidden` greedily. All remaining units are visible. The caller (WP-D) supplies `isContraband(cid) → boolean`.
9. Default fit (`fit:'default'`):
   - `deepCopy(hull.fit0)`, resized to `hull.slots`.
   - Then `K.SCENARIO_EXTRAS[scenario]`, each placed in the first empty slot of its type that passes canFit; failures are skipped. The extras are `{ trader: [], smuggler: [], hunter: ['seeker_missile', 'scanner_1'], pirate: ['cargo_scoop'] }`.
   - `create` fills every `ammoCap`. `fit:'empty'` gives all null.
10. `loadout(hull, role, tier 0..3, rng)`:
    - Starts from `hull.fit0`. Navy uses `min(3, tier + 1)`. Upgrades go into the first slot of the type whose current item is null or cheaper:
      - Primaries by tier: tier 0 keeps fit0; tier 1 picks from `[pulse_laser, beam_laser]`; tier 2 from `[beam_laser, plasma_cannon, railgun]`; tier 3 from `[plasma_cannon, railgun, beam_laser]`.
      - Police and navy: `ion_disruptor` in primary[0] when tier ≥ 1.
      - Pirates and hunters: `seeker_missile` in secondary[0] when tier ≥ 1, and `torpedo` in secondary[1] at tier 3.
      - Traders keep fit0.
      - Turrets: `gun_turret`; navy at tier 3 gets `point_defence`.
      - Utility, in order: `shield_<min(3,tier)>` when tier ≥ 1 (replaces a lower shield), `armour_1` at tier ≥ 2, `scanner_1` for police and navy, `ecm` for navy at tier ≥ 2.
    - Every pick passes canFit; failures are skipped. The table is `K.LOADOUT`.
11. `defaultLivery(id) = ST.hulls.get(id).livery ?? null`. `ShipState.livery === null` means "use the default", which may itself be null (the untouched painting, 0.9).
12. `stats` is pure and deterministic. The same input gives a deep-equal output, and it never reads `world`.

**Uses**: `ST.hulls.get`, `ST.hulls.RULES`, `ST.equipment.get`, `ST.equipment.STAT_KEYS`, `ST.equipment.RULES`, `ST.goods.get`, `ST.missions.reserved`, `ST.util.clamp`, `ST.util.round`, `ST.util.deepCopy`.

### ST.economy (`economy.js` + `economy-trade.js`)

Owns markets: equilibrium stock (scaled by value), lazy stock relaxation, prices, spread, tax, tradeability, trading with per-unit price impact, haggling, fuel price, remembered price snapshots and the trade computer search. Legality comes from `ST.law.contraband`; C does not define a legality table of its own.

**Public API**
```js
MarketRow = { id, stock, s0, mid, buy, sell,               // buy = unit price the player pays (qty 1); sell = player receives
              trend: -1|0|1, level,                         // level = mid / refMid
              legal: 'legal'|'restricted'|'illegal'|'embargo',
              room: 'front'|'back'|'none',                  // where it trades here; 'none' = cannot trade
              canBuy, canSell, available,                   // available = canBuy && stock ≥ 1
              reason: null|'illegal'|'embargo'|'tech'|'no_demand',
              held, avgCost,                                // player's qty and round(cost/qty) (0 if none)
              event: kind|null, specialty: Specialty|null, haggled: -1|0|1|null, liked: -1|0|1 }
Market = { dockId, systemId, day, owner: factionKey|null, government, tax, spread, backRoom: boolean,
           fuel: int, rows: MarketRow[36], goods: { [cid]: MarketRow }, order: cid[] }   // rows in ST.goods.LIST order
Quote  = { ok, reason, side, qty, max, total, unit, first, last, tax, hotQty, specQty, reportChance }
TradeResult = { ok, reason, side, qty, total, unit, profit, reported: boolean }
Legality = { state, room, canBuy, canSell, black, reason }   // black = room === 'back'

ST.economy = {
  K,
  market(world, dock) → Market | null,                       // query
  quote(world, dock, cid, qty, side) → Quote,                // query; side 'buy' | 'sell' (player's view)
  trade(world, dock, cid, qty, side) → TradeResult,
  haggle(world, dock, cid) → { ok, reason, outcome: 'better'|'same'|'insult'|null, text: TextRef|null },
  legality(world, dock, cid) → Legality,
  remember(world, dock) → void,
  bestKnown(world, cid, side) → [{ dockId, s, price, day, age, stale, distance }],   // ≤ 5, current galaxy
  fuelPrice(world, dock) → int,
  advance(world, fromDay, toDay) → void,
  legalState(world, factionKey, government, cid) → 'legal'|'restricted'|'illegal'|'embargo',  // ADDITION
  equilibrium(seed, dock) → { [cid]: S0 },                   // ADDITION
  priceLevel(world, dock, cid) → { mid, level }              // ADDITION
};
```

**Rules**
1. Inputs:
   - From the dock: `P = clamp(dock.pop, 0, 10)`, `T = dock.tech`, `e = dock.economy`.
   - From the commodity: `prodW = c.prod[e] || 0`, `consW = c.cons[e] || 0`, `techOk = T ≥ c.techMin ? 1 : 0`.
   - `size = 20 + 16 × P`.
   - Value factor `vf = clamp(sqrt(K.VALUE_REF / c.base), 0.12, 2.5)` with `K.VALUE_REF = 150`. Cheap bulk goods get deep stocks; luxuries get shallow ones, so 10 units move their price strongly.
2. Stock:
   - `stocked = T ≥ c.techMin − 3` and `legalState(...) !== 'illegal'`, or the dock has a back room (`room` rules, rule 11).
   - `share = 0.35 + 0.55 × prodW × techOk + 0.10 × consW`. `specMul = 1.5` for a local specialty, else 1.
   - `S0 = stocked ? max(3, round(size × share × specMul × vf)) : 0`. `Sv = max(3, round(0.15 × size × vf))`.
   - Price reference: `S = S0 > 0 ? S0 : Sv`.
   - Demand: if `S0 = 0` and `consW = 0`, the dock has no demand. Then `canSell = false` and `reason 'no_demand'`.
3. Mid price at stock σ: `mid(σ) = clamp(c.base × E × r(σ)^el × techF × evF × specF, 0.25 × c.base, 4 × c.base)` (a float), where:
   - `E = clamp((1 + 0.133 × consW) / (1 + 0.18 × prodW × techOk), 0.6, 1.45)`. Weight 3 gives 1.40 for a consumer and 0.65 for a producer.
   - `el = 0.35 + 0.5 × c.vol`.
   - `r(σ) = clamp(S / max(σ, 0.5), 1/3, rmax)`, with `rmax = 3` when `S0 > 0` and `1.5` for an unstocked dock with demand.
   - `techF = cat ∈ {manufactured, hightech} ? clamp(1 + 0.05 × (c.techMin − T), 0.8, 1.35) : 1`.
   - `evF = ST.events.factor(world, dock, cid)`. `specF = 0.85` for a local specialty, else 1.
   - `refMid = mid(S)` with `evF = 1`. `level = mid(stock) / refMid`. `trend = level > 1.08 ? 1 : level < 0.92 ? −1 : 0`.
4. Spread: `sp = clamp(TEMPER_INFO[temper].spread − 0.015 × mood − 0.0002 × repOwner + hg + (room === 'back' ? 0.04 : 0), 0.02, 0.18)`, where:
   - `temper` is the merchant's temper (A ids, including `'hothead'`).
   - `mood = ST.npc.mood(world, dockId)` (−1..1).
   - `repOwner = ST.player.rep(world, owner)` (0 if unowned).
   - `hg` is −0.02 for haggled 1, +0.03 for −1, and 0 otherwise.
5. Tax (player purchases only):
   - By dock government: democracy .03, corporate .02, monarchy .05, theocracy .04, military .04, commune .01, anarchy 0, pirate 0. Unowned system: 0.
   - Tariff: +0.05 if `repOwner ≤ −20`; +0.03 if the player has rep ≥ 40 with any faction in `ST.diplomacy.enemiesOf(st, owner)`. The total is capped at 0.12.
6. Unit prices (σ is the stock before that unit):
   - Buy unit: `bu(σ) = max(su(σ−1) + 1, ceil(mid(σ−1) × (1+sp) × (1+tax)))`. Buying unit k of an order uses `σ = stock − k`.
   - Sell unit: `su(σ) = max(1, floor(mid(σ+1) × (1−sp) × hotF × tasteF × specB))`. Selling unit k uses `σ = stock + k`.
   - `hotF`: 1 for a clean unit. A hot unit gets 0.6 on the front counter of a lawful dock, and 0.9 in the back room or at an anarchy/pirate dock.
   - `tasteF`: 1.05 for a liked commodity, 0.95 for a disliked one, else 1.
   - `specB = 1 + clamp(bonus, 0, 0.6)` for units in `cargo[c].spec` bought at a dock in another system, else 1.
   - Sell order of units: spec units, then clean units, then hot units. Row `buy`/`sell` = `bu(stock)`/`su(stock)` for a clean unit.
7. Quote validation, in order. Every failure still fills `max`, the largest feasible qty:
   - `'no_market'`
   - `'qty'` (not an integer, or below 1, or above 999)
   - `'illegal'` or `'embargo'` (room `'none'` for this side)
   - `'tech'` (buy with `S0 = 0`)
   - `'no_demand'` (sell, rule 2)
   - `'no_stock'` (`qty > floor(stock)`)
   - `'no_space'` (`qty > ST.ships.cargoFree(player, world)`)
   - `'no_credits'` (`total > credits`)
   - `'no_cargo'` (sell more than held)
   - `'saturated'` (sell where `stock + qty > 3 × S + 20`)

   `reportChance = (hotQty > 0 && room === 'front' && owner && gov ∉ {anarchy, pirate}) ? min(0.5, 0.25 + 0.05 × security) : 0`, with `security = ST.diplomacy.security(seed, st, s)` (0..5).
8. trade:
   - Rejects `'not_docked'`, and `'legal'` when `ST.law.status(world, owner).state === 'fugitive'`. Then runs quote.
   - On ok it touches the market: on first touch it stores all 36 current stocks, rounded. Then it adjusts the stock by ±qty and sets `entry.day = world.day`.
   - Buy: `credits −= total`; `ST.player.addCargo(world, cid, qty, total, 0)`. A local specialty also adds `spec[dockId] += qty`.
   - Sell: `ST.player.removeCargo(world, cid, qty, { prefer:'spec' })` returns the removed cost.
     - `profit = total − removedCost`; `credits += total`.
     - `stats.profit += profit` (it may decrease); `stats.trades++`.
   - Mood: +0.03 if `total ≥ 1000`; +0.03 when selling a liked commodity; −0.02 for a disliked one.
   - Report: roll with `ST.rng.stream(seed,'hot',dockId,floor(day),cid).chance(reportChance)`. On a hit, call `ST.law.crime(world, owner, 'hot_goods', { value: hotTotal, dockId })`, where hotTotal is the credits paid for the hot units, and set `reported = true`.
   - Ends with `remember(world, dock)`.
9. Lazy stock:
   - Untouched market: `stockU(day) = S0 × evStock × (1 + 0.3 × c.vol × N(day))`.
     - `N` is value noise with knots every 7 days: `u(k) = 2 × stream(seed,'mkt',dockId,cid,k).next() − 1`; `N = lerp(u(k), u(k+1), smooth(frac(day/7)))`, `k = floor(day/7)`.
     - `evStock = clamp(evF^−0.5, 0.4, 2)`.
     - The result is never stored and never negative.
   - Touched market: `stock(now) = target + (stored − target) × (1 − kc)^n`, with `target = stockU(now)`, `kc = 0.10 + 0.15 × c.vol` and `n = max(0, floor(now) − floor(entry.day))`.
10. advance(world, fromDay, toDay):
    - Drops a touched market entry when every commodity satisfies `|stock(now) − target| ≤ max(1, 0.03 × S)`, or when `now − entry.day > 60`.
    - If more than 80 entries remain, drops the oldest entries that are at least 20 days old (hard cap 120 drops the oldest regardless).
    - Prunes `world.merchants` entries where `|mood(now) − mood0| < 0.02`, `floor(now) > floor(entry.day)` and `haggled` is empty. Caps the map at 80, oldest first.
11. Legality and tradeability:
    - **Jurisdiction.** `owner = ST.diplomacy.ownerKey(seed, st, s)` of the dock's system, and `gov = ST.law.jurisdiction(world, systemId).government`. This is the government of the most populous dockable of the system (ties go to the lower body index). Every dock of a system therefore shares one legality, the same one police scans use.
    - `legalState(world, fk, gov, cid) = (fk ? ST.law.contraband(world, fk, gov)[cid] : null) || c.legal`. An unowned system uses `ST.law.contraband(world, null, gov)`. C has no own government, ethos or embargo tables.
    - Room by state:
      - `legal` → `'front'`.
      - `restricted` → `'front'` if the dock government is `corporate|anarchy|pirate` or `repOwner ≥ 40` (permit); otherwise `'back'`.
      - `illegal` → `'front'` at an `anarchy|pirate` dock; otherwise `'back'`.
      - `embargo` → `'back'`.
    - `'back'` becomes `'none'` without `dock.services.blackMarket`. `canBuy = room !== 'none' && S0 > 0`; `canSell = room !== 'none' && !(S0 = 0 && consW = 0)`. `reason` is `'illegal'|'embargo'|'tech'|'no_demand'|null`.
12. Haggle:
    - Rejects `'not_docked'`, and `'done'` if `haggled[cid]` exists for this visit.
    - With `ti = TEMPER_INFO[temper]`: `better = ti.haggleWin + 0.15 × mood + (repOwner ≥ 50 ? 0.05 : 0)`, `insult = ti.haggleInsult − 0.10 × mood`. Each is clamped to 0..1. If the sum is above 1, both are scaled to sum to 1. `same` = the remainder.
    - Roll with `stream(seed,'haggle',dockId,floor(day),cid)`, so reloading gives the same result.
    - Effects: better → `haggled = 1`, mood +0.02. same → `0`. insult → `−1`, mood −0.10 (−0.20 for `'hothead'`).
    - `text = ST.npc.line(merchant, 'haggle_' + outcome)`.
13. `fuelPrice = clamp(round(0.2 × mid_fuel_gas(stock)), 2, 60)`. Then ×1.25 at anarchy/pirate and ×0.9 at tech ≥ 5, rounded, with a minimum of 2.
14. remember:
    - Writes `known[g].prices[dockId] = { day, buy: {cid: bu} for available rows, sell: {cid: su} for canSell rows }`.
    - Caps at 40 docks per galaxy (drops the oldest day).
    - Price maps are kept for at most 4 galaxies: the current one plus the 3 most recent by `max(day)`. Older galaxies keep `visited` only.
15. bestKnown:
    - Searches only `known[loc.g].prices`. `'buy'` sorts ascending; `'sell'` sorts descending; ties go to the younger entry.
    - `age = day − entry.day`; `stale = age > 20`; `distance = ST.routes.distance(galaxy, loc.s, s)`.
    - It never generates markets. UIs gate it on `ST.ships.stats(ship).trade > 0`.
16. All prices are deterministic functions of `(seed, world state)`. `market()`, `quote()`, `legality()` and `priceLevel()` never mutate `world`.
17. `priceLevel` evaluates only `mid(stock)` and `refMid` for one commodity. It costs O(events of that system) and is memoised per `(dockId, cid, floor(day))` in a module Map (max 4 096, cleared when the day changes).

**Uses**: `ST.galaxy.dock`, `ST.galaxy.system`, `ST.galaxy.galaxy`, `ST.galaxy.parseId`, `ST.diplomacy.ownerKey`, `ST.diplomacy.enemiesOf`, `ST.diplomacy.security`, `ST.law.contraband`, `ST.law.jurisdiction`, `ST.law.crime`, `ST.law.status`, `ST.routes.distance`, `ST.events.factor`, `ST.npc.merchant`, `ST.npc.mood`, `ST.npc.setMood`, `ST.npc.line`, `ST.player.rep`, `ST.player.addCargo`, `ST.player.removeCargo`, `ST.ships.cargoFree`, `ST.ships.stats`, `ST.species.TEMPER_INFO`, `ST.goods.LIST`, `ST.goods.get`, `ST.rng.stream`, `ST.world.diplo`.

### ST.events (`events.js`)

Owns economic events: a seeded timeline per system plus war effects derived from `DiploState`. Also owns the news feed and cantina rumours.

**Public API**
```js
ActiveEvent = { id, kind, g, s, dock: dockId|null, faction: factionKey|null, commodity: cid|null,
                start, end: number|null, source: 'seed'|'diplo' }
Rumour = { text: TextRef, truth: boolean, kind: 'event'|'price'|'pirates', systemId, dockId: dockId|null,
           commodity: cid|null }
ST.events = {
  K, KINDS,                                 // KINDS = ['shortage','surplus','festival','plague','strike','boom','blockade','war_demand']
  roll(world, fromDay, toDay) → NewsItem[], // rebuilds world.events cache, emits news, returns the new items
  active(world, systemId) → ActiveEvent[],  // query
  factor(world, dock, cid) → number,        // query, 0.4..2.5
  pushNews(world, item) → boolean,          // false if duplicate id
  rumour(world, dock) → Rumour[],           // 1..3, stable for the day
  onDiplomacy(world, newsItems) → int,      // number pushed
  upcoming(world, systemId, days) → ActiveEvent[]   // ADDITION
};
```

**Rules**
1. Timeline:
   - Per system and 30-day slot `k = floor(day/30)`, use `rng = stream(seed,'ev',g,s,k)`.
   - Event count: 0 (p .50), 1 (p .38), 2 (p .12).
   - Per event: `start = k×30 + rng.int(30)`, `dur = rng.irange(lo, hi)`, `end = start + dur`, `id = 'e'+g+'-'+s+'-'+k+'-'+i`.
   - `active()` checks slots k−1 and k (the maximum duration is 30).
2. Kind table:

| kind | weight | days | target | factors |
| --- | --- | --- | --- | --- |
| shortage | 25 | 5–15 | 1 dock, 1 commodity weighted `1+consW` | that commodity ×1.7 |
| surplus | 25 | 5–15 | 1 dock, 1 commodity weighted `1+prodW` | ×0.6 |
| festival | 10 (+10 tourism) | 5–8 | 1 dock | spirits, spices, art, exotic_fabrics ×1.4; grain, protein ×1.15 |
| plague | 6 (−4 if tech ≥ 7) | 10–30 | 1 dock | medicine ×2.0; protein ×1.2; exotic_creatures ×0.6 |
| strike | 10 (+5 industrial/mining, 0 commune) | 5–12 | 1 dock | every commodity with prodW ≥ 2 ×1.3 |
| boom | 10 (+5 hightech/tradehub) | 15–30 | 1 dock | machinery, tools, electronics, robots ×1.3; consumer_goods ×1.25; luxury cat ×1.15 |
| blockade | 6 × (1 + (5−security0)/5) | 5–12 | whole system | all ×1.25; restricted cat ×1.4 |
| war_demand | dynamic | while at war | owner territory | small_arms, munitions, combat_drones ×1.5; medicine ×1.3; ship_parts ×1.25; alloys, fuel_cells ×1.2; luxury cat ×0.85 |

   Commodity picks are only among goods with `S0 > 0` and room `'front'` at the target dock.
3. War effects in `factor()`:
   - `st = world.diplo[g]`, or `ST.diplomacy.init(seed, g)` if it is missing. `owner = ST.diplomacy.ownerOf(st, s)`.
   - If the owner is in any war: `w = clamp(1 − maxExhaustion/100, 0.4, 1)`, and each war_demand factor becomes `1 + (f − 1) × w`.
   - If `ST.diplomacy.frontline(seed, st, s)`: an extra ×1.15 on every commodity whose `c.legal !== 'illegal'`.
4. `factor = clamp(Π applicable factors, 0.4, 2.5)`. It is a pure function of `(seed, world.day, world.diplo)`. Calling `roll` never changes it.
5. roll:
   - Rebuilds `world.events` = the seeded events of the current galaxy that are active or start within 10 days, in systems within news range, plus one `war_demand` record per active war (`source:'diplo'`, `start = war.since`, `end: null`). Max 64, nearest first.
   - News range: 150 units from `loc.s`, or 300 when `ST.ships.stats(ship).trade > 0`.
   - News: every seeded event in range with `start ∈ (fromDay, toDay]`, or already active and not yet reported, gets `pushNews` with:
     - `id = 'ev:' + eventId`, `kind`;
     - `text = text('startrader.news.' + kind, { dock, system, goods, days })`;
     - `art`: festival→'festival', plague→'plague', blockade→'battle', war_demand→'war', surplus/boom→'convoy', shortage/strike→null.
   - At most 6 per call.
6. pushNews: assigns `id = 'n' + (++flags.newsSeq)` if missing, rejects a duplicate id, prepends, then truncates to 60.
7. onDiplomacy: pushes at most the 10 newest per call, with `id = 'dip:' + g + ':' + (item.id || day + kind)`. Art: war 'war', peace 'peace', incident 'battle'.
8. rumour:
   - Uses `rng = stream(seed,'rumour',dockId,floor(day))` and draws `n = 1 + rng.int(3)` rumours from this pool:
     - (a) `upcoming()` events within 200 units in the next 10 days, giving `startrader.rumour.event.<kind>`.
     - (b) price tips: a dock within 150 units with `priceLevel(...).mid ≥ 1.25 ×` the local mid for a commodity stocked here, giving `startrader.rumour.price`.
     - (c) the lowest-security system within 150 units, giving `startrader.rumour.pirates`.
   - Each rumour is false with p 0.25: a random dock within 200 units and a random kind or commodity with no matching active or upcoming event, `truth:false`. False rumours use the same keys. UIs never show `truth`.

**Uses**: `ST.galaxy.galaxy`, `ST.galaxy.system`, `ST.galaxy.dockables`, `ST.galaxy.dock`, `ST.galaxy.systemsNear`, `ST.diplomacy.init`, `ST.diplomacy.ownerOf`, `ST.diplomacy.frontline`, `ST.diplomacy.security`, `ST.economy.priceLevel`, `ST.economy.equilibrium`, `ST.economy.legality`, `ST.ships.stats`, `ST.goods.LIST`, `ST.goods.nameKey`, `ST.rng.stream`, `ST.util.text`.

### ST.npc (`npc.js`)

Owns the persistent merchant of each dockable, captains for sim ships, port staff, flavoured text lines and merchant mood.

**Public API**
```js
Merchant = NpcRef & { dockId, tastes: { likes: [cid, cid], dislikes: [cid] }, mood0 }   // mood0 −0.5..0.5
ST.npc = {
  K,
  merchant(seed, dock) → Merchant,                // deterministic, cached (module Map, max 256)
  make(rng, role, opts) → NpcRef,                 // opts { species, temper, faction, economy }
  forEnt(seed, g, s, ent) → NpcRef,
  line(npc, situation, params) → TextRef,
  mood(world, dockId) → number,                   // query, decayed
  setMood(world, dockId, delta) → number,
  staff(seed, dock, role) → NpcRef                // ADDITION: 'bartender'|'shipwright'|'official'|'giver'
};
```

**Rules**
1. merchant:
   - Uses `rng = stream(seed,'merchant',dockId)`.
   - Species weights: human 3, saurid 2, aveni 2, chitari 2, ossari 2, pell 2 (+2 tradehub), myrr 1, vitrae 1, synth 1 (+2 tech ≥ 7), gorr 1 (+2 mining).
   - `char = ST.species.pickChar(rng, 'merchant', sp, dock.economy)`.
   - Temper ids are `ST.species.TEMPERS` (`generous, greedy, shrewd, naive, hothead, jovial`). Each weighs 1. At anarchy/pirate: greedy ×2, hothead ×2. Commune: generous ×2. Corporate: shrewd ×2.
   - `name = ST.names.person(rng, sp)`.
   - Likes: 2 distinct commodities from the luxury and manufactured categories. Dislikes: 1 other commodity.
   - `mood0 = clamp(TEMPER_INFO[temper].mood0 + round2(rng.range(−0.1, 0.1)), −0.5, 0.5)`.
   - `seed = ST.rng.seedOf(seed,'merchant',dockId)`.
2. `make(rng, role, opts)` and `forEnt`:
   - Characters come from `ST.species.pickChar(rng, role, species|null, economy|null)`. Roles map as: trader/civ → 'merchant'; hunter → 'pirate' (the list `p-human-1, p-gorr-1, p-saurid-1, p-synth-1`).
   - The species is the character's species. The temper is `rng.pick(TEMPERS)` unless `opts.temper` is given.
3. forEnt:
   - Uses `rng = stream(seed,'captain',g,s,ent.id,ent.role)`.
   - Police and navy have a main character per faction (`hash32(faction) % list.length`), picked with p 0.7, otherwise a random one of the role.
   - The name comes from `ST.names.person`.
4. staff uses `stream(seed,'staff',dockId,role)` and `pickChar`. A pirate/anarchy bartender prefers `b-myrr-1` (p 0.6).
5. Line keys:
   - Merchant: `startrader.npc.merchant.<situation>.<temper>.<n>`, with the temper id verbatim (for example `greet.hothead.1`).
   - Staff: `startrader.npc.<role>.<situation>.<n>`.
   - `n = hash32(npc.seed + ':' + situation + ':' + (params && params.v || 0)) % variants`. Variants: greet and farewell 3, all others 2. `params` are passed through.
6. Merchant situations (19): greet, greet_friend (rep ≥ 40), greet_cold (rep ≤ −20), buy_ok, sell_ok, bulk (≥ 50 units), haggle_better, haggle_same, haggle_insult, no_credits, no_space, no_stock, illegal, hot_goods, like, dislike, black_market, war, farewell.
7. Staff situations:
   - bartender: greet, rumour_intro, no_rumour, farewell.
   - shipwright: greet, buy_ship, cant_afford, farewell.
   - official: greet, fine_paid, wanted, loan_ok, loan_refused, farewell.
8. Mood:
   - Stored in `world.merchants[dockId] = { mood, day, haggled }`. A missing entry means mood = mood0.
   - `mood(now) = mood0 + (m − mood0) × 0.85^max(0, now − day)`.
   - setMood: `m' = clamp(mood(now) + delta, −1, 1)`; stores `day = world.day`, creating `haggled: {}` if needed.

**Uses**: `ST.species.BY_ID`, `ST.species.TEMPERS`, `ST.species.TEMPER_INFO`, `ST.species.pickChar`, `ST.names.person`, `ST.galaxy.dock`, `ST.rng.stream`, `ST.rng.seedOf`, `ST.rng.hash32`, `ST.util.text`.

### ST.player (`player.js` + `player-services.js`)

Owns credits (with a controlled overdraft into debt), cargo, reputation with drift, ranks, net worth, loans, insurance, gate pass, charter, the shipyard and outfitter stock, and all docked services.

**Public API**
```js
// Player gains: claims: { [factionKey|'any']: int }   (bounty claims owned by WP-D, stored by C)
// Player.legal[fk] = { fine, bounty, crimes, last }   (last = day of the newest crime; WP-D writes it)
// Player.cargo[c] = { qty, cost, hot, spec?: { [dockId]: qty } }   (Σ spec ≤ qty; hot ≤ qty)
Rank = { index, key, next: number|null, progress: 0..1 }
StockRow = { id, kind: 'hull'|'item', price, available: boolean, reason: null|'tech'|'rep'|'stock' }
ShipOffer = { ok, reason, hullId, price, tradeIn, net,          // net = price − tradeIn (negative = paid out)
              moved: [{ slot, index, item }], sold: [{ slot, index, item, refund }], cargoOk }
ST.player = {
  K,                                                    // RANKS, SCENARIOS, CHARTER, OVERDRAFT_REASONS, prices
  create(opts) → Player,                                // opts { name, scenario, shipName, seed }
  addCredits(world, n, reason, opts) → boolean,         // opts { overdraft: 'debt' } (rule 21)
  addCargo(world, cid, qty, cost, hot) → int,           // units added (clipped to cargoFree(player, world))
  removeCargo(world, cid, qty, opts) → { qty, cost, hot, spec },   // opts.prefer 'clean'|'hot'|'spec'
  cargoQty(world, cid) → int,
  addRep(world, factionKey, delta) → number,
  rep(world, factionKey) → number,
  ranks(world) → { trade: Rank, combat: Rank, notoriety: 0..100 },
  netWorth(world) → int,
  shipyardStock(world, dock) → StockRow[], outfitterStock(world, dock) → StockRow[],
  shipOffer(world, dock, hullId) → ShipOffer,           // ADDITION (shipyard confirm; buyShip runs the same code)
  buyShip(world, dock, hullId) → OpResult & { paid, tradeIn, moved, sold },
  buyItem(world, dock, slot, index, itemId) → OpResult & { paid, refund },
  sellItem(world, dock, slot, index) → OpResult & { refund },
  buyAmmo(world, dock, itemId, n) → OpResult & { n, paid },
  repair(world, dock) → OpResult & { hp, paid },
  refuel(world, dock, units) → OpResult & { units, paid },
  emergencyFuel(world, units) → OpResult & { units, paid },   // ADDITION (rule 22)
  paint(world, dock, livery) → OpResult & { paid },
  loan(world, amount) → OpResult & { debt }, repay(world, amount) → OpResult & { paid },
  insure(world, dock) → OpResult & { paid, until },
  buyGatePass(world, dock) → OpResult & { paid },
  buyCharter(world, dock) → OpResult & { paid },
  log(world, textRef) → void,
  loanLimit(world) → int, insuranceCost(world) → int,  // ADDITIONS
  record(world, stat, delta) → void                     // ADDITION
};
```

**Rules**
1. Scenarios (`K.SCENARIOS`). The ship uses the default fit (`hull.fit0` plus the scenario extras, ships rule 9) and a full tank.

| id | hull | credits | debt | reputation set by world.create | legal state |
| --- | --- | --- | --- | --- | --- |
| trader | sparrow | 2 000 | 0 | owner +20, other majors of galaxy +5 | clean |
| smuggler | drifter | 1 500 | 6 000 | owner −5, all clans +10 | clean |
| hunter | wasp | 1 200 | 0 | owner +15, other majors +5, clans −20 | clean |
| pirate | corsair | 800 | 0 | home clan +30, other clans +10, foe major −30 | `legal[foe] = { fine:0, bounty:2500, crimes:1, last: day }` |

2. create returns `rep {}`, `legal {}`, `marque {}`, `claims {}`, all stats 0, `passes { gate:false }` and `insurance 0`. The name is trimmed to ≤ 24 characters (default `'Captain'`).
3. Ranks:
   - Trade rank uses `max(0, stats.profit)`. Thresholds: `[0, 5e3, 2e4, 6e4, 1.5e5, 4e5, 1e6, 2.5e6, 6e6, 1.5e7]`.
   - Combat rank uses `stats.kills`. Thresholds: `[0, 3, 8, 16, 32, 64, 128, 256, 512, 1024]`.
   - Keys `startrader.rank.trade.0..9` / `combat.0..9`. `progress = (v − t[i]) / (t[i+1] − t[i])`, or 1 at the top rank.
   - `notoriety = clamp(4 × stats.piracy + floor(Σ legal.bounty / 1000), 0, 100)`.
4. `netWorth = credits + ST.ships.value(ship) + Σ floor(qty × base × 0.8) − debt`.
5. Loans:
   - `loanLimit = max(0, clamp(2000 + floor(0.5 × max(0, netWorth + debt)) + 2500 × tradeRank.index, 2000, 2e6) − debt)`.
   - Taking a loan needs docked + `services.admin` (`'service'`), an integer amount ≥ 100 (`'qty'`) and `amount ≤ loanLimit` (`'limit'`).
   - Interest: 0.4 % per whole day, compounded in `ST.world.advance`: `debt = min(5e6, ceil(debt × 1.004^n))`.
   - `repay` pays `min(amount, credits, debt)`. Reasons: `'debt'` when the debt is 0; `'no_credits'` when credits are 0.
6. Insurance:
   - `insuranceCost = max(200, round(0.05 × ST.hulls.listPrice(hull)))`.
   - Buying needs admin. It sets `insurance = max(insurance, day) + 30`.
   - The policy pays out once, on a pod death (world rule 8): a new hull of the same id with fit0. Then `insurance = 0`. `buyShip` sets `insurance = 0`.
7. Gate pass: price 150 000. Needs admin, dock tech ≥ 6 (`'tech'`), and `'done'` if already owned. Sets `passes.gate = true`.
8. Charter (`K.CHARTER = 25 000 000`):
   - Checks in order: admin (`'service'`); tech ≥ 8 or a faction capital (`'tech'`); `rep(owner) ≥ 0` (`'rep'`); law state clean or offender (`'legal'`); `debt === 0` (`'debt'`); credits (`'no_credits'`); `'done'` if `flags.victory` is set.
   - Effect: `credits −= CHARTER`, `flags.victory = day`, `flags.charterDock = dockId`, log `startrader.log.charter`.
9. shipyardStock (A rule 6 is the authority; C implements it once through `ST.hulls.saleOk`):
   - Shipyard tier 0 → `[]`.
   - A hull is listed iff `services.shipyard ≥ hull.yardTier` and `ST.hulls.saleOk(hull.sale, dock, repOwner)`.
   - Each listed hull is present with p 0.85 per `stream(seed,'yard',dockId,floor(day/30))`. Hulls with `yardTier ≤ 1` and `sale 'any'` are always present.
   - `price = round(ST.hulls.listPrice(id) × (1 + 0.1 × rng.range(−1,1)) × (1 − 0.001 × max(0, repOwner)))`.
   - Row reasons, in order: `'tech'` (`hull.techMin > tech`), `'rep'` (`repOwner < hull.repMin`), `'stock'` (not present this month).
10. outfitterStock: the same scheme. An item is listed iff `item.tier ≤ services.outfitter` and `ST.equipment.saleOk(item.sale || 'any', dock, repOwner)`. Presence p 0.85 per month; tier ≤ 1 `'any'` items are always present. `price = round(item.price × (1 + 0.08 × range(−1,1)))`. Reasons `'tech'` (`item.techMin > tech`), `'rep'` (`repOwner < (item.repMin || 0)`), `'stock'`. Tier 0 → `[]`.
11. shipOffer and buyShip:
    - The new ship is `ST.ships.create(hullId, { fit:'default', name: old.name })` (fit0, full ammo).
    - Carry-over: old items are taken in the order primary, secondary, turret, utility, by index:
      - (a) an item that passes canFit on an empty slot of its type moves there, with its ammo clamped to the cap;
      - (b) otherwise, if a fit0 item of the same group with a lower `item.price` occupies a slot, the old item replaces it and the fit0 item is sold at 50 %;
      - (c) otherwise the old item is sold at 50 %.
    - `tradeIn = value(old ship with the moved items removed) + Σ round(0.5 × replaced fit0 item.price)`. `net = price − tradeIn`.
    - buyShip checks, in order: `'not_docked'`, `'service'` (shipyard 0), `'stock'`, `'tech'`, `'rep'`, `'legal'` (state wanted or fugitive with the owner), `'no_space'` (`cargoUsed(player, world) > newStats.cargo`), `'no_credits'` (`net > credits`).
    - Effect: `credits −= net` (a negative net is paid out), the new ship replaces the old one, `livery = null`, `insurance = 0`, log `startrader.log.ship_bought`.
12. buyItem checks: `'not_docked'`, `'service'` (outfitter 0), `'stock'`, `'tech'`, `'rep'`, canFit reasons, `'no_space'` (capacity after the swap < `cargoUsed(player, world)`), `'no_credits'` (`price + ammoFill − refundOld > credits`). The old item is sold at `round(0.5 × price)`. A new ammo weapon is filled to its cap at `weapon.ammoPrice` per round (included in `paid`).
13. sellItem checks, in order: `'not_docked'`, `'service'` (outfitter ≥ 1 needed), `'empty'`, `'no_space'` (capacity after removal < cargoUsed). The refund is `round(0.5 × item.price)` plus the 50 % ammo value. Ammo is dropped per ships rule 4.
14. buyAmmo: `'not_docked'`, `'service'` (outfitter ≥ 1), `'not_fitted'`, `'full'`, `'no_credits'`. `n` is clipped to the free cap and the credits; `paid = n × weapon.ammoPrice`.
15. Repair:
    - Available with shipyard ≥ 1 or outfitter ≥ 1 (`'service'`). The effective per-hp cost is perHp × 0.9 at tech ≥ 7 and × 1.2 when shipyard = 0.
    - Partial when credits are short (`ok:true, reason:'partial'`). `'no_credits'` at 0 credits; `'full'` when hp is full.
16. Refuel: needs docked. `units` defaults to the free tank space. Partial when credits are short (`'partial'`); `'full'` when the tank is full. The price is `ST.economy.fuelPrice`. Returns `{ units, paid }`.
17. Paint: needs shipyard ≥ 1. Price `1500 × hull.size`. Colours must match `/^#[0-9a-f]{6}$/` (`'livery'`). `null` resets to the default for the same price.
18. addRep: clamps to −100..100. Spill-over happens once, not recursively: factions allied with the target (relation ≥ 60) get `round(0.25 × delta)`; when delta > 0, factions at war with the target get `−round(0.25 × delta)`. Returns the new value.
19. Cargo:
    - addCargo clips to `cargoFree(player, world)`, sums `cost` and adds `hot` (`true` = all units).
    - removeCargo removes units in `prefer` order (`clean`: clean → spec → hot; `spec`: spec units from other systems → clean → hot; `hot`: hot first). The removed cost is `round(cost × q / qty)`. The entry is deleted at 0 units.
20. `log`: prepends `{ day, text }`, cap 120. `record(world, stat, delta)`: `stat` must be a `Player.stats` key; integer delta, floor 0 (profit may be negative).
21. addCredits(world, n, reason, opts):
    - `n ≥ 0` always succeeds (credits are capped at 2e9).
    - For `n < 0` and `credits + n ≥ 0` it deducts.
    - Otherwise it fails (false, no change) unless `opts.overdraft === 'debt'` and `reason ∈ K.OVERDRAFT_REASONS = ['fine','surrender','collateral','emergency_fuel']`. Then `debt += −(credits + n)` and `credits = 0`, provided `debt` stays ≤ 5e6 (else false, no change).
    - An overdraft never adds credits.
22. emergencyFuel(world, units): the in-flight purchase from a hailed trader (D/E effect).
    - `unit = 3 × ST.economy.fuelPrice(world, flags.lastDock)`. `units` is clipped to the free tank.
    - Paid through `addCredits(world, −paid, 'emergency_fuel', { overdraft:'debt' })`. Reasons `'full'`, `'debt'` (cap reached).
    - Logs `startrader.log.emergency_fuel`.

**Uses**: `ST.ships.create`, `ST.ships.stats`, `ST.ships.canFit`, `ST.ships.fit`, `ST.ships.value`, `ST.ships.repairCost`, `ST.ships.cargoUsed`, `ST.ships.cargoFree`, `ST.economy.fuelPrice`, `ST.law.status`, `ST.diplomacy.relation`, `ST.diplomacy.enemiesOf`, `ST.diplomacy.ownerKey`, `ST.factions.get`, `ST.galaxy.dock`, `ST.galaxy.system`, `ST.hulls.get`, `ST.hulls.listPrice`, `ST.hulls.saleOk`, `ST.equipment.get`, `ST.equipment.saleOk`, `ST.goods.get`, `ST.rng.stream`, `ST.world.diplo`.

### ST.world (`world.js`)

Owns world creation, the clock, the flows (launch, land, jump, gate jump, enter, death) and their state changes, plus the summary for endings and save slots. `jump` and `gateJump` call `enter` themselves; no other caller does.

**Public API**
```js
ST.world = {
  K,                                          // { START_DAY: 3200, SECONDS_PER_DAY: 144, NEWS_DAYS: 45,
                                              //   REP_FLOOR: -20, REP_DRIFT_DAYS: 5, STRAIN_DMG: 0.3 }
  create(opts) → World,                       // opts { seed, name, scenario, difficulty, shipName }
  galaxy(world) → Galaxy, system(world) → System, dock(world) → Dockable|null,
  diplo(world, g?) → DiploState,              // lazily init + advance to world.day
  advance(world, days) → { news: int, wholeDays: int },
  launch(world) → OpResult & { from },
  land(world, sim, dockId) → OpResult & { dock },
  jump(world, sim, toS, opts) → OpResult & { days, fuel, distance, strained: boolean, damage: int },
  gateJump(world, sim) → OpResult & { fee, toG, toS },
  enter(world) → { systemId, firstVisit },
  death(world, sim) → { outcome: 'rescued'|'pod'|'dead'|'gameover', dock: dockId|null, lostCargo: int, fee: int },
  summary(world) → Summary
};
Summary = { name, scenario, difficulty, day, days, credits, debt, netWorth, hull, shipName,
            systemName, dockName, systems, galaxies,            // systems = Σ visited, galaxies = keys of known
            trade: Rank, combat: Rank, tradeRank, combatRank, notoriety,   // tradeRank/combatRank = Rank.index
            insurance: { until, value },                         // until = player.insurance (0 = none);
                                                                 // value = until ≥ day ? listPrice(hull) : 0
            stats: Player.stats, victory: number|null }
```

**Rules**
1. create:
   - Requires a non-empty seed of at most 64 characters (otherwise it throws `TypeError`). Sets `v = ST.VERSION`, `day = 3200` and `settings.difficulty` (default `'normal'`).
   - Start: `dockId = ST.galaxy.startDock(seed, scenario)` (B applies `START_G` and the scenario predicates). Then `{g, s} = ST.galaxy.parseId(dockId)`. C has no start search of its own.
   - Pirate: home clan = `dock.clan`, else `clans[0]` (B guarantees one). Foe = the owner major of the owned system nearest to the start system (by `ST.routes.distance`), excluding the start system, and never the owner of the start system. Ties go to the lower s. If none exists, the first major of the galaxy that is not the start owner.
   - Initialises:
     - `diplo[g]` (init, then advance to day);
     - `known[g] = { visited:[s], prices:{} }`;
     - scenario reputation and legal state (player rule 1);
     - `flags = { newsSeq:0, lastDock: dockId, startDay: day }`;
     - empty `markets`, `merchants`, `missions { active:[], boards:{}, done:0 }`, `events`, `news` and `log`.
   - Starts docked at `dockId`. Then `ST.economy.remember`, `ST.events.roll(world, day, day)`, log `startrader.log.start.<scenario>`.
2. advance(world, days):
   - `days` is clamped to 0..400. `from = day`; `day = from + days`. Then, in this exact order:
     1. `items = ST.diplomacy.advance(seed, diplo(world), day)`; `ST.events.onDiplomacy(world, items)`
     2. `ST.events.roll(world, from, day)`
     3. `ST.economy.advance(world, from, day)`
     4. `ST.law.decay(world, days)`
     5. `ST.missions.tick(world)`
     6. Loan interest for `n = floor(day) − floor(from)` whole days
     7. Reputation drift: `k = floor(day/5) − floor(from/5)`; every `rep[key] < −20` becomes `min(−20, rep[key] + k)`
     8. News pruning: drop news with `day < world.day − 45`, cap 60
   - `stats.days = floor(day − flags.startDay)`.
   - Flight time: the flow passes `simSeconds / 144` days, at most once per real second.
3. launch:
   - `'not_docked'` if `loc.dock` is null.
   - Sets `flags.launchFrom = loc.dock`, `flags.lastDock = loc.dock`, `loc.dock = null`, `loc.pos = null`.
   - Calls `ST.missions.onEvent(world, { type:'launch', dockId })`.
4. land(world, sim, dockId):
   - `'docked'` if already docked.
   - `'not_ready'` if sim is non-null and not `sim.end && sim.end.kind === 'dock' && sim.end.dockId === dockId`.
   - `'refused'` (or the reason from canDock) if `!ST.law.canDock(world, dockId).ok`. This re-checks at completion: E checks canDock before the docking run as well.
   - Sync from `ST.sim.player(sim)`: `ship.hp = clamp(round(ent.hp), 1, stats.hp)`; `ammo[id] = Σ mount.ammo`.
   - Effects: `loc.dock = dockId`, `loc.pos = null`, `flags.lastDock = dockId`. If `floor(day) > floor(merchants[dock].day)`, `haggled = {}`.
   - Then `ST.economy.remember`, `ST.missions.onEvent(world, {type:'dock', dockId})`, log `startrader.log.docked`.
   - On any refusal the world is unchanged. The flow must call `ST.sim.resume(sim, reason)` and show the reason.
5. jump(world, sim, toS, opts):
   - The charge is not re-checked through `ST.sim.canJump`. The proof that the charge finished is `sim === null`, or `sim.end && sim.end.kind === 'jump' && sim.end.toS === toS`. Otherwise the reason is `'not_ready'`.
   - `'docked'` if docked.
   - `check = ST.routes.check(galaxy, loc.s, toS, stats, fuel)`; its `'range'`/`'fuel'` reason is passed through.
   - Exception: `check.reason === 'fuel' && check.lane && opts && opts.strain` is allowed as a strained hop.
   - Effect:
     - Sync hp.
     - Fuel: `fuel −= check.fuel`, or for a strained hop `fuel = 0`, `damage = ceil(K.STRAIN_DMG × stats.hp × (1 − fuelBefore / check.fuel))` and `hp = max(1, hp − damage)`.
     - Clock: `advance(world, ST.routes.jumpDays(distance) × (strained ? 1.5 : 1))`.
     - Location and stats: `flags.arriveFrom = oldS`, `loc.s = toS`, `loc.pos = null`, `stats.jumps++`, `stats.distance += round(distance)`.
     - Log `startrader.log.jumped` (`startrader.log.strain` when strained). Then `enter(world)`.
   - On refusal the flow calls `ST.sim.resume(sim, reason)`.
6. gateJump(world, sim):
   - Proof: `sim === null` or `sim.end.kind === 'gate'`, else `'not_ready'`.
   - `gate = ST.routes.gateOf(galaxy, loc.s)`; `'no_gate'` if there is none.
   - `fee = passes.gate ? 0 : ST.routes.gateFee(seed, g, gate.toG)`; `'no_credits'` if credits are short.
   - Effect:
     - `credits −= fee`; `advance(world, 1)` (in the old galaxy).
     - `loc = { g: toG, s: toS, dock: null, pos: null }`; `flags.arriveFrom = 'gate'`.
     - Initialises `diplo[toG]` if missing. Keeps at most 8 diplo entries: drops the least recently visited, never the current one.
     - Initialises `known[toG]`. Then `ST.events.roll(world, day, day)` and `enter(world)`.
7. enter:
   - Adds `loc.s` to `known[g].visited` if missing (`firstVisit`).
   - With `stats.trade > 0`, calls `ST.economy.remember` for every dockable of the system.
   - Then `ST.missions.onEvent(world, {type:'enter', systemId})` and log `startrader.log.arrived`.
   - It runs exactly once per arrival, from jump or gateJump. The flow never calls it.
8. death (always `ST.missions.onEvent(world, {type:'death'})`; all cargo is cleared; `lostCargo` = units lost):
   - easy → `rescued`: back at `flags.lastDock` with the fit kept, hp and fuel full, `fee = min(credits, round(0.1 × value(ship)))`, `advance(1)`.
   - normal or hard with `stats.escape > 0` → `pod`:
     - New ship: the same hull with fit0 if `insurance ≥ day`, otherwise a sparrow with fit0. Then `insurance = 0`.
     - Docked at `flags.lastDock`; `advance(2)`.
   - normal without a pod → `dead`: `flags.dead = true`; the flow offers the autosave.
   - hard without a pod → `gameover`: `flags.dead = true`; the flow removes `'auto'`.
   - Every outcome logs `startrader.log.death.<outcome>`.
9. `summary` is a query. Names are resolved through `ST.galaxy`; there are no texts.

**Uses**: `ST.galaxy.universe`, `ST.galaxy.galaxy`, `ST.galaxy.system`, `ST.galaxy.dockables`, `ST.galaxy.dock`, `ST.galaxy.parseId`, `ST.galaxy.startDock`, `ST.routes.check`, `ST.routes.distance`, `ST.routes.jumpDays`, `ST.routes.gateOf`, `ST.routes.gateFee`, `ST.diplomacy.init`, `ST.diplomacy.advance`, `ST.diplomacy.ownerKey`, `ST.factions.list`, `ST.events.roll`, `ST.events.onDiplomacy`, `ST.economy.advance`, `ST.economy.remember`, `ST.law.decay`, `ST.law.canDock`, `ST.law.status`, `ST.missions.tick`, `ST.missions.onEvent`, `ST.sim.player`, `ST.hulls.listPrice`, `ST.player.*`, `ST.ships.*`, `ST.rng.stream`.

### ST.save (`save.js` + `save-clamp.js`)

Owns save export and import (versioned, validated, clamped), the compact encoding and the slot index. It never touches `localStorage` itself; storage is passed in.

**Public API**
```js
SlotSummary = Summary & { slot, exists: true, bytes, savedAt: number|null }   // or { slot, exists:false }
ST.save = {
  K,                                   // { SLOTS:['auto','1','2','3'], MAX_EXPORT: 400000, MAX_IMPORT: 1000000,
                                       //   FLAG_RE, FLAG_MAX: 256, TYPED_PARAMS }
  export(world, opts) → string,        // opts { now } (ms from flow; core never reads a clock)
  import(text) → { ok, reason, world, warnings: string[] },
  slots(storage) → SlotSummary[4],
  write(storage, slot, world, opts) → { ok, reason, bytes },
  read(storage, slot) → { ok, reason, world },
  remove(storage, slot) → boolean,
  clamp(raw, warnings) → World         // ADDITION (save-clamp.js); used by import, exported for tests
};
```

**Rules**
1. File format: `{ "format":"startrader-save", "v":1, "savedAt", "summary": Summary, "world": … }`. Compact encoding: `markets[d].stock` and `known.prices[d].buy/sell` become arrays of 36 integers in `ST.goods.LIST` order. `−1` means absent in prices; stock is always present. Import expands them back.
2. Export size: if the JSON exceeds 400 000 characters, trim in this order until it fits: known prices to 20 per galaxy; log to 60; news to 30; markets to the 40 newest; mission boards emptied. The typical target is 150 KB.
3. Import rejects with these reasons:
   - `'too_big'` (length > 1 000 000), `'json'`, `'format'`.
   - `'version'` (`v < 1` or `v > ST.VERSION`). Older versions run through `MIGRATIONS[v]` in sequence (empty for v1).
   - `'invalid'` (seed or player missing, or an unknown hull).
   - Anything else is clamped or dropped, with one warning string per dropped section.
4. Clamping table (`ST.save.clamp`):

| field | rule |
| --- | --- |
| seed | string, trimmed, 1..64 chars |
| day | finite, 0..1e7 |
| loc.g / loc.s | int 0..63 / int `< galaxy.systems.length` (else 0) |
| loc.dock | must be a dockable of that system, otherwise null; if both dock and launchFrom are null → first dockable |
| player.name | ≤ 24 chars |
| scenario / difficulty | in the scenario list / `easy`, `normal`, `hard` |
| credits / debt | int 0..2e9 / int 0..5e6 |
| insurance | 0..day+30 |
| ship.fit | arrays resized to hull slots; items checked in order with canFit, failing ones set null |
| ship.hp / fuel / ammo | 1..stats.hp / 0..stats.fuel / 0..ammoCap |
| ship.livery | hex triple or null |
| cargo | known ids, qty int 1..9999, Σ qty ≤ stats.cargo (drop cheapest base first); cost int 0..1e9; hot 0..qty; Σ spec ≤ qty, keys match the bodyId regex |
| rep / legal / marque keys | `/^g\d{1,2}-[fc]\d{1,2}$/`, ≤ 400 keys; rep −100..100; fine/bounty int 0..1e7; crimes int 0..9999; last 0..day |
| claims | keys factionKey regex or `'any'`, ≤ 400; int 0..1e7 |
| stats | int 0..1e12; profit −1e12..1e12 |
| diplo | ≤ 8 galaxies; matrix dimension must equal `ST.diplomacy.init(seed,g)`, else re-init; values −100..100 |
| markets / merchants | ≤ 120 / ≤ 80; stock 0..100000; mood −1..1; haggled ∈ {−1, 0, 1} |
| known | ≤ 16 galaxies; visited unique ints ≤ 110; prices ≤ 40 per galaxy, ints 0..1e7 |
| missions | `ST.missions.sanitize(m, world)`; without it: active ≤ 6, boards ≤ 20 × 8 offers |
| events / news / log | ≤ 64 / 60 / 120 |
| TextRef | key `/^startrader\.[a-z0-9_.]+$/`; params ≤ 8 entries; a value is a string ≤ 80, finite number, boolean, nested TextRef (depth ≤ 2), an array ≤ 8 of these, or a typed param `{k: string\|number}` with exactly one key k ∈ `K.TYPED_PARAMS` |
| flags | key `/^[a-zA-Z0-9_.:-]{1,64}$/`; value finite number, boolean or string ≤ 64; ≤ 256 keys; special key `course` (below) |
| flags.course | `{ g: int 0..63, from: int, to: int, path: int[] ≤ 64 (each < systems.length), day: number }`, else dropped |

   - `K.TYPED_PARAMS = ['cr','commodity','hull','item','faction','system','dock','day','qty','dist','pct','rank']`.
   - Flag overflow: keep every key without a dot. Then keep dotted keys by numeric value descending (day stamps first; strings and booleans last; ties by key) up to 256.
5. write:
   - Reasons: `'slot'` for an unknown slot; `'ironman'` for hard difficulty when the slot is not `'auto'`; `'in_flight'` when `loc.dock === null` and `!flags.launchFrom`; `'quota'` when `storage.set` throws.
   - Writes `aurago.desktop.startrader.save.<slot>.v1`, then the index `aurago.desktop.startrader.saves.v1 = { v:1, slots: { [slot]: SlotSummary } }`.
6. read:
   - On failure, copies the raw text once to `…save.<slot>.v1.bak` (only if the bak key is empty) and returns the reason.
   - `slots()` rebuilds a missing or corrupt index from each save's `summary`, parsing at most 4 saves.
7. Round trip: `import(export(w)).world` deep-equals `w` for every world within the caps, including D's `bribe.*`, `forged.*`, `forgedDay.*` and `rumour.*` flags, G's `cantina.*` flags, H's `course`, `claims` and `legal.last`. Export output is stable (key order fixed).

**Uses**: `ST.galaxy.galaxy`, `ST.galaxy.dock`, `ST.hulls.get`, `ST.ships.stats`, `ST.ships.canFit`, `ST.goods.LIST`, `ST.diplomacy.init`, `ST.missions.sanitize`, `ST.world.summary`, `ST.VERSION`.

### Anti-exploit analysis

1. **A same-market round trip always loses.** Buy at stock σ costs `≥ su(σ−1)+1`. Selling it back pays `floor(mid(σ)(1−sp))`. `mid` does not increase with stock and `sp ≥ 0.02`, so the loss is ≥ 4 % plus rounding.
2. **A single two-market trip has a finite best size.**
   - `Π(q) = Σ_{k<q} [su_B(σB+k) − bu_A(σA−k)]` is concave, so it has a finite q*.
   - Value scaling makes q* small for luxuries. For art (S0 ≈ 15 at a mid dock), 10 units move `r` by ×1.5–3, which eats most of the margin. High-value runs therefore favour small holds less than before, and bulk goods (S0 up to 450) reward big holds.
3. **Repeating the loop gives linear income, never compounding.** Markets recover at `kc ≤ 0.25` per day, and each jump costs ≥ 1 day plus fuel. Steady-state profit per day per commodity is ≤ `kc × S × (midB − midA)`, which is independent of the bankroll.
4. **Lazy markets cannot be reset.** Entries are dropped only when converged, after 60 days, or past the 20-day LRU (leftover deviation ≤ 0.9^20 ≈ 12 %). Untouched stock is a pure function of (seed, day).
5. **Haggling cannot be rerolled.** It happens once per commodity per visit, seeded by `(dock, floor(day), cid)`. The spread clamp keeps `sp ≥ 0.02`.
6. **Specialty units are bounded.** The bonus is ≤ 60 %, it applies only to units bought at the origin and sold in another system, and the origin price rises per unit.
7. **Ships, equipment, insurance and loans give no loop.**
   - Resale is ≤ 60 % for hulls and 50 % for items. Carry-over moves items at their own value; it creates no credits.
   - listPrice includes fit0, so a bundle cannot be bought and stripped for profit (the stripped items sell at 50 % of their price).
   - Insurance replaces the hull once per policy, after the pod and the cargo are lost.
   - Loans charge interest. An overdraft only converts an outflow of the four listed reasons into debt, never adds credits, and stops at the 5e6 debt cap.
   - Emergency fuel costs 3× the price.
8. **Hot cargo and legality.** Markets and police share one jurisdiction and one `ST.law.contraband` table, so a good sold on the front counter is never contraband in that system. Hot units pay 0.6 on lawful front counters, and the report chance is 0.25–0.5.
9. **Event arbitrage is limited.** 25 % of rumours are false, and event factors are clamped to 0.4..2.5 and still go through stock impact.

### Texts

The WP-C fragment is `assets/startrader/i18n/en/c.json`. WP-C writes all keys below.

| prefix | scheme / examples | keys |
| --- | --- | --- |
| `startrader.reason.` | one key per code: `no_credits, no_space, no_stock, no_cargo, no_market, no_demand, qty, illegal, embargo, tech, rep, legal, service, stock, saturated, slot, index, item, max, empty, full, not_fitted, not_docked, not_ready, docked, range, fuel, no_gate, refused, done, debt, limit, livery, partial, ironman, in_flight, quota, json, format, version, too_big, invalid` | 42 |
| `startrader.npc.merchant.` | `<situation>.<temper>.<n>` with tempers `generous, greedy, shrewd, naive, hothead, jovial`, e.g. `greet.hothead.0` ("Make it quick or get out.") | 240 |
| `startrader.npc.{bartender,shipwright,official}.` | `<situation>.<n>`, e.g. `official.loan_ok.1` | 28 |
| `startrader.news.` | `<kind>` and `<kind>.end` for 8 kinds; params `{dock}`, `{system}`, `{goods}`, `{days}` | 16 |
| `startrader.rumour.` | `event.<kind>` (8), `price`, `pirates`, `intro.0..2` | 13 |
| `startrader.event.` | `<kind>` short names | 8 |
| `startrader.legal.` | `legal, restricted, illegal, embargo, front, back, none` | 7 |
| `startrader.rank.` | `trade.0..9`, `combat.0..9` | 20 |
| `startrader.scenario.` | `<id>.name`, `<id>.desc` | 8 |
| `startrader.log.` | `start.<scenario>` (4), `docked, arrived, launched, jumped, strain, gate, charter, loan, repay, insured, ship_bought, item_bought, emergency_fuel, death.<outcome>` (4), `trade_big, reported` | 24 |
| `startrader.haggle.` | `better, same, insult` | 3 |

Total: about 409 keys. Params use `{name}` placeholders. A param may be a nested TextRef (goods names via `ST.goods.nameKey`) or a typed param (`K.TYPED_PARAMS`). Commodity, hull and equipment names are WP-A keys.

### Tests

`scripts/test-startrader-economy.mjs`:
- `PASS ships-stats-deterministic`: the same ShipState gives deep-equal stats; `world` is never read.
- `PASS ships-stats-formulas`: hp, shield, shieldRegen, speed, cargo, hidden, range, scan and dps match rule 2 for hand-built fits on 3 hulls, using A's RULES values.
- `PASS ships-every-item-counts`: for every fittable item, fitting it on a hull where it passes canFit changes at least one ShipStats field.
- `PASS ships-stat-keys-covered`: every STAT_KEYS key is reflected in ShipStats (consumed or passed through); the field list equals the published one.
- `PASS ships-range-clamp`: range is always within 60..220.
- `PASS ships-canfit-reasons`: index, item, slot; two shields → `max`; cargo_rack ×4 ok and ×5 `max`; hidden_compartment ×2 ok and ×3 `max`; weapons unlimited.
- `PASS ships-fit-clamps`: removing armour clamps hp; removing a launcher drops its ammo.
- `PASS ships-value-repair`: value and repairCost formulas; the value of a new ship < listPrice.
- `PASS ships-default-fit-is-fit0`: for all 14 hulls, `create(...,{fit:'default'}).fit` equals fit0 (plus the scenario extras when given), every item passes canFit, and ammo is full.
- `PASS ships-default-livery`: `defaultLivery(id) === hull.livery ?? null` for all hulls.
- `PASS ships-loadout-valid`: 14 hulls × 6 roles × 4 tiers produce only canFit-valid fits.
- `PASS ships-hidden-split`: contraband fills the hidden hold by base value.
- `PASS ships-cargo-reserved`: `cargoUsed(player, world)` includes `missions.reserved(world)`.
- `PASS eco-s0-rules`: producers have a larger S0 than consumers; value scaling (water S0 > art S0 at the same dock); specialty ×1.5.
- `PASS eco-ratio-targets`: with weight 3 and techOk, `E` is 0.65 for a producer and 1.40 for a consumer, within 0.01.
- `PASS eco-no-demand`: an unstocked dock with consW 0 refuses sell with `no_demand`; with consW > 0, r ≤ 1.5.
- `PASS eco-price-monotone`: mid does not increase as stock rises, for 36 goods at 5 docks.
- `PASS eco-price-clamps`: mid is within 0.25..4 × base.
- `PASS eco-spread-range`: spread is within 0.02..0.18 for every temper × mood × rep extreme, including `hothead`.
- `PASS eco-buy-gt-sell`: `buy ≥ sell + 1` for every good at 20 docks.
- `PASS eco-roundtrip-loses`: buy q and sell q at the same dock on the same day loses credits for q ∈ {1, 10, 100}.
- `PASS eco-loop-bounded`: 200 A↔B round trips show non-increasing profit per trip after trip 3, and total profit ≤ the analytic bound.
- `PASS eco-hull-ladder`: over 10 seeds, the best route within range 70 of the start, with optimal q per trip. Profit/trip(mule, 20k) ≥ 1.8 × sparrow; packhorse(200k) ≥ 1.5 × mule; payback (price difference / gain per trip) ≤ 12 trips for the mule and ≤ 20 for the packhorse.
- `PASS eco-bulk-impact`: the total for 50 units > 50 × the price of 1 unit.
- `PASS eco-quote-reasons`: each reason of rule 7 is triggered, and `max` is correct.
- `PASS eco-trade-mutates`: credits, cargo cost, stock, stats.profit and the snapshot are updated; market() and quote() do not mutate.
- `PASS eco-market-rows-shape`: `market().rows` has 36 MarketRows in LIST order with every field typed per the shape; `goods[id] === rows[i]`.
- `PASS eco-lazy-relax`: the closed form equals day-by-day iteration within 1e-9.
- `PASS eco-untouched-noise`: deterministic, smooth (|Δ| per day ≤ 0.3 × vol × S0 / 3) and ≥ 0.
- `PASS eco-prune`: converged and > 60-day entries are dropped; the LRU keeps entries younger than 20 days.
- `PASS eco-legality-from-law`: `legalState` equals `ST.law.contraband(...)[cid] || c.legal` for 200 random (dock, cid); room rules; back room only with a black market.
- `PASS eco-front-never-contraband`: for every dock of 3 galaxies, a good with room `'front'` is never contraband for `ST.law.scan` in that system.
- `PASS eco-haggle-once-seeded`: a second haggle returns `done`; identical after a JSON copy; the distribution over 3000 seeds is within ±0.04 of TEMPER_INFO.
- `PASS eco-hot-goods`: hotF 0.6 vs 0.9; reportChance = 0.25 + 0.05 × security; a report calls `law.crime(…,'hot_goods',{value})`.
- `PASS eco-best-known`: sorting, the 40-per-galaxy cap and the 4-galaxy cap.
- `PASS eco-fuel-price`: within 2..60.
- `PASS events-deterministic`: active() is identical across fresh loads; factor() is independent of roll() calls.
- `PASS events-durations-factors`: all seeded events over 365 days follow the table; factor is within 0.4..2.5.
- `PASS events-war-effect`: a constructed war raises munitions and lowers luxury; exhaustion scales the effect.
- `PASS events-news-dedupe`: rolling the same interval twice adds nothing; news ≤ 60.
- `PASS events-rumour-false-share`: 0.25 ± 0.04 over 2000 rumours; false rumours have no matching event.
- `PASS npc-merchant-deterministic`: the same seed and dock give an identical merchant; the char comes from pickChar with role merchant; the temper ∈ TEMPERS.
- `PASS npc-line-keys`: every key produced by line() for all situations, tempers (incl. hothead) and variants exists in c.json.
- `PASS npc-mood-decay`: 0.85 per day toward mood0; setMood clamps.

`scripts/test-startrader-world.mjs`:
- `PASS world-create-scenarios`: 4 scenarios × 20 seeds start at `ST.galaxy.startDock(seed, scenario)` with the scenario ship (fit0 + extras), credits and rep/legal per the table.
- `PASS world-pirate-foe`: the foe is never the owner of the start system; the legal entry has a bounty of 2500.
- `PASS world-create-deterministic`: the same opts give a deep-equal world.
- `PASS world-advance-order`: stubs record diplomacy, events, economy, law, missions, interest, rep drift, news.
- `PASS world-rep-drift`: −50 reaches −20 after 150 days and never rises above −20 through drift; values ≥ −20 are untouched.
- `PASS world-loan-interest`: 10 days at 0.4 % compound with ceil; the 5e6 cap holds.
- `PASS world-launch-land`: state changes; haggled resets only on a later day; a refused dock returns `refused` and leaves the world unchanged; `not_ready` without a matching sim.end.
- `PASS world-jump-after-end`: with `sim.end = {kind:'jump', toS}` the jump succeeds; `not_ready` for a mismatching toS; null sim ok.
- `PASS world-jump-enter-once`: one jump produces exactly one `enter` mission event, one visited insert and one `arrived` log.
- `PASS world-jump-strain`: a lane hop with low fuel and `{strain:true}` empties the tank, damages the hull (hp ≥ 1) and takes 1.5× the days; without strain it returns `fuel`.
- `PASS world-gate-jump`: fee vs pass, new galaxy diplo/known initialised, ≤ 8 diplo entries, enter once.
- `PASS world-death-difficulty`: easy gives rescued; normal with pod and insurance gives the same hull with fit0; normal without a pod gives dead; hard without a pod gives gameover.
- `PASS world-summary-fields`: every Summary field is present and typed; insurance.value is 0 when the policy has expired.
- `PASS player-ops-reasons`: every listed reason for buyShip, buyItem, sellItem (incl. not_docked, service), buyAmmo, repair, refuel, paint, loan, repay, insure, gate pass and charter.
- `PASS player-shipyard-a-rules`: listing follows yardTier/saleOk/techMin/repMin; the price is based on listPrice.
- `PASS player-ship-carryover`: items move, upgrade over fit0 by group, or are sold at 50 %; `shipOffer` equals the buyShip effect; credits are conserved per the formula.
- `PASS player-overdraft`: overdraft only for the listed reasons; credits never go negative; the debt cap refuses.
- `PASS player-emergency-fuel`: 3× price through debt; clipped to the tank.
- `PASS player-ranks-networth`: thresholds, progress and the netWorth formula.
- `PASS player-charter-victory`: success sets flags.victory; a second call returns `done`.
- `PASS player-rep-spill`: ally +25 %, war enemy −25 %, clamped.
- `PASS save-roundtrip`: a played world (30 actions, with D/G/H flags, course, claims and legal.last) survives deep-equal.
- `PASS save-size`: a maxed world exports ≤ 400 000 characters; a typical one ≤ 150 000.
- `PASS save-clamp-fuzz`: 500 mutated saves import without throwing, and every field is in range.
- `PASS save-textref-params`: array params and typed params survive; invalid ones are dropped with a warning.
- `PASS save-flags-overflow`: 400 dotted flags are cut to 256, keeping undotted keys and the newest day stamps.
- `PASS save-reject`: too_big, json, format and version reasons; the .bak is written once.
- `PASS save-slots-ironman`: index rebuild, ironman refusal, in_flight refusal, quota on a throwing storage.

### Risks
- C relies on WP-A names: the STAT_KEYS form, the RULES keys `shieldRegen, shieldDelay, energyRegen, cruise, sensorBase, ionDecay, ionDecayHp, boostDrain, cloakDrain`, the TEMPER_INFO fields `spread, haggleWin, haggleInsult, mood0`, `pickChar`, `listPrice` and `saleOk`. The pass-through rule keeps unknown keys alive, and the coverage tests fail loudly on any mismatch.
- Shared jurisdiction depends on D exposing `ST.law.jurisdiction` with the same "most populous dockable" rule. Without it, markets and scans drift apart again. `eco-front-never-contraband` guards this.
- `sim.end` (`{kind, toS, dockId}`) and `ST.sim.resume` are E's. If E names them differently, every jump and dock refuses with `not_ready`.
- The hull-ladder test thresholds depend on A's prices. If they fail when A's catalogue lands, the only knobs are `economy.K.VALUE_REF` and the `vf` clamp, not the test thresholds.
- Per-dock flags from D and G grow with play. The 256-key overflow rule drops the oldest day stamps, which is acceptable only if D and G store day numbers as values (requested).
- Specialty units add `cargo[c].spec`. Every cargo-touching module (sim scoop, law confiscation, missions) must use `removeCargo` to keep `spec` and `hot` consistent.

### API additions
- `ST.ships.loadout(hullId, role, tier, rng)`: NPC fits for WP-E, so that fitting rules live in one place.
- `ST.ships.hiddenSplit(player, isContraband)`: WP-D scans need to know which units the hidden hold covers.
- `ST.ships.cargoUsed(player, world?)`, `cargoFree(player, world?)`: an optional world adds `ST.missions.reserved(world)` (passengers, survivors).
- `ST.economy.legalState(world, fk, gov, cid)`: a thin wrapper over `ST.law.contraband` for markets and tests (economy-trade.js).
- `ST.economy.equilibrium(seed, dock)`: S0 per commodity for tests, events and map overlays.
- `ST.economy.priceLevel(world, dock, cid)`: a cheap, memoised mid and level for the H overlay and rumours.
- `ST.events.upcoming(world, systemId, days)`: rumours and missions reference future events.
- `ST.npc.staff(seed, dock, role)`: persistent bartender, shipwright, official and giver for G and D.
- `ST.player.shipOffer(world, dock, hullId)`: the shipyard confirm shows trade-in, moved and sold items before buying.
- `ST.player.emergencyFuel(world, units)`: a way back for a stranded player (trader hail), paid through debt.
- `ST.player.loanLimit(world)`, `ST.player.insuranceCost(world)`: the admin UI shows limits and prices before acting.
- `ST.player.record(world, stat, delta)`: one way for sim, law and missions to update stats.
- `ST.save.clamp(raw, warnings)`: the clamp table in its own file (save-clamp.js), exported for fuzz tests.
- Extra parameters: `ST.player.addCredits(world, n, reason, opts)` (overdraft), `ST.player.removeCargo(world, cid, qty, opts)`, `ST.world.jump(world, sim, toS, opts)` (strain), `ST.save.export(world, opts)`, `ST.save.write(storage, slot, world, opts)`, `ST.world.diplo(world, g?)`.
- Shapes: `ShipStats` (the single field list), `FitCheck`, `FitObject`, `Market`, `MarketRow`, `Quote`, `TradeResult`, `Legality`, `ActiveEvent`, `Rumour`, `Merchant`, `Rank`, `StockRow`, `ShipOffer`, `Summary`, `SlotSummary`, `OpResult`. The Player gains `claims`; `legal[fk].last`; the cargo entry gets optional `spec`; `flags.course`.
- Files: `economy-trade.js`, `player-services.js` and `save-clamp.js` (loader, kit CORE and guard lists, one coordinator edit).
- Constants: `K` on every WP-C module; `ST.events.KINDS`.

### Requests to other work packages
- **WP-A, `ST.equipment.STAT_KEYS`:** publish every key with its mode (add/mul/max), using the `<stat>Mul` naming for multipliers. Include `scoop` and `repair` as add keys, and `ecm, pd, tractor, cargoScoop, scanCargo, boost, cloak, autodock, trade, escape` as max keys.
- **WP-A, `ST.hulls.RULES` / `ST.equipment.RULES`:** expose `shieldRegen` (0.08), `shieldDelay` (3), `energyRegen` (0.20), `cruise` (8), `sensorBase` (6000), `ionDecay` (8), `ionDecayHp` (0.01, so that capital ships can be ion-disabled by 2+ disruptors), `boostDrain` and `cloakDrain` (30).
- **WP-A, `Item.weapon.rate`:** shots per second for bolts; a beam's `dmg` is per second (used for `ShipStats.dps`).
- **WP-A, `ST.species.TEMPER_INFO[temper]`:** `{ spread, haggleWin, haggleInsult, mood0 }` for all six ids, including `'hothead'`. Also `ST.species.pickChar(rng, role, speciesId|null, economy|null) → charId`.
- **WP-A, sale predicates:** `ST.hulls.saleOk(sale, dock, repOwner) → boolean` and `ST.equipment.saleOk(...)`, implementing A rule 6 once. Also `ST.hulls.listPrice(hullId) → int` (hull + fit0).
- **WP-B, `ST.galaxy.startDock(seed, scenario) → dockId`:** must guarantee for the trader a market with at least one commodity buyable under 2 000 cr that some dock within one jump of range 70 consumes with weight ≥ 2 (test in B). The pirate start dock lies in a system that has a clan.
- **WP-B, `ST.routes.check`:** returns `{ ok, reason, fuel, distance, lane: boolean }`. Also confirm the government and economy ids, `Dockable.pop` 0..10 and `security()` as an int 0..5. C no longer reads ethos.
- **WP-D, `ST.law.status`:** returns `{ state, fine, bounty }`. `ST.law.crime` accepts `'hot_goods'` with `{ value, dockId }`. `ST.law.contraband(world, fk|null, gov)` returns `{ [cid]: 'restricted'|'illegal'|'embargo' }`. New `ST.law.jurisdiction(world, systemId) → { owner, government, dockId }` (most populous dockable, ties to the lower body index), also used by `scan`.
- **WP-D:** `payFine` and surrender with short credits use `ST.player.addCredits(world, −n, 'fine'|'surrender', {overdraft:'debt'})` and confiscate cargo through `removeCargo`. Collateral uses `'collateral'`. The trader hail offers 'request fuel' via `ST.player.emergencyFuel`. Per-dock flags (`bribe.*`, `forged.*`, `forgedDay.*`, `rumour.*`) store a day number and are deleted 60 days after it in `law.decay`. Provide `ST.missions.reserved(world) → int` and `ST.missions.sanitize(m, world)`. Use hidden +4 from A, not +6.
- **WP-E:**
  - Define `sim.end = { kind: 'jump'|'gate'|'dock'|'death', toS?, dockId? }` and add `ST.sim.resume(sim, reason)`, which clears `sim.end` and cancels the jump or docking state.
  - Re-check `ST.law.canDock` at docking completion.
  - `requestJump(sim, world, toS, { strain:true })` allows a lane hop with low fuel.
  - Read only the ShipStats names above (`scan`, `autodock`, `repair`, `scoop`, `pd`, `ecm`, `cloak`, `cloakEnergy`, `ionDecay`, `shieldRegen`, `shieldDelay`), and drop the duplicate constants.
  - Honour and clear `flags.launchFrom` and `flags.arriveFrom`. Pods call `ST.player.addCargo`; kills call `ST.player.record`.
- **WP-F:**
  - T10 deletes its `ST.world.enter` call.
  - On any refusal from `land`, `jump` or `gateJump`, call `ST.sim.resume(sim, reason)` and show `startrader.reason.<code>`.
  - The market reads `market().rows` (MarketRow) and `ShipStats.trade`, and compares the reason codes of this part (`no_credits`). Haggle reads `.outcome`; refuel reads `{ units, paid }`.
  - `fill` resolves nested TextRefs, arrays and `K.TYPED_PARAMS`.
  - Autosave after an ok `land` and `launch`; advance at most once per real second.
- **WP-G:** the shipyard confirm uses `ST.player.shipOffer`; the outfitter delta uses `ShipStats.dps`; endings and slots use the Summary fields above (`days, systems, galaxies, tradeRank, insurance {until, value}`). Drop the request that buyShip moves all fittings: the carry-over is player rule 11. `cantina.*` flags store a day number.
- **WP-H:** `flags.course` uses exactly `{ g, from, to, path, day }`. The planner warns, and H/F ask for confirmation, before a hop that exceeds the current tank.
- **WP-J:** the HUD reads `ShipStats.scan` and `scanTier`, and the wanted indicator reads `ST.law.status(...).state`.

### Review notes
1. ShipStats now aggregates A's STAT_KEYS (add/mul/max) with A's RULES and publishes one flat field list. The flags sub-object is removed, and E/D/J/G/F are asked to adopt the names.
2. world.jump/gateJump use `sim.end` as proof, with no canJump call. `enter` stays inside jump/gateJump, and F T10 drops its call.
3. `'hothead'` is used everywhere, including the text keys. Spread, haggle and mood0 come from TEMPER_INFO; C's tables are deleted, and portraits use `pickChar`.
4. canFit uses slot/group/max only. The default fit is fit0, defaultLivery is hull.livery, the stock lists follow yardTier/sale/techMin/repMin via `saleOk`, and the price uses listPrice. The old rules 3, 9 and 11 and their tier lists are deleted.
5. legalState delegates to `ST.law.contraband`; C keeps only the room/permit rules. The hot report uses D's formula and `'hot_goods'` with `{value}`.
6. The flag regex is widened, `course` is validated, `claims` and `legal.last` are added, the addCredits overdraft is added, and cargoUsed/cargoFree take an optional world.
7. Same as 6. TextRef params also accept arrays ≤ 8 and typed params. Flag overflow is capped at 256 with a pruning rule, and D/G are asked to store day stamps.
8. Resolved together with 1, 3 and 4. hidden_compartment follows A's +4 / max 2, and D is asked to use that.
9. Resolved as 2: no re-validation through canJump; only routes.check, plus a strained lane hop.
10. The splits economy-trade.js, player-services.js and save-clamp.js are planned, with file contents and size estimates, as one coordinator edit.
11. Resolved as 1, with the test `ships-every-item-counts` added.
12. Legality comes only from `ST.law.contraband`, with a shared jurisdiction (`ST.law.jurisdiction`) and the test `eco-front-never-contraband`. The ethos thresholds are gone from C.
13. jump and land accept an ended sim, and refusals leave the world unchanged. The flow resumes through the new `ST.sim.resume` (E request), and E re-checks canDock. Partly rejected: `enter` stays in world.jump (per 2/9) instead of moving to the flow, so the invariant is testable in Node.
14. E is retuned to 0.65/1.40, unstocked docks give `no_demand` or r ≤ 1.5, S0 is value-scaled with `vf`, and the test `eco-hull-ladder` is added with concrete thresholds.
15. world.create uses `ST.galaxy.startDock`, and the pirate foe excludes the start system's owner. The trader route guarantee is requested from B.
16. Rep drift toward −20 is added, the overdraft for fines and surrender (D) is added, `emergencyFuel` is added, a strained lane jump is added, and H/F are asked to warn before an over-tank hop.
17. All shared numbers are read from A's RULES/TEMPER_INFO, with no C duplicates. `ionDecay` is a ShipStats field, and the formula is requested from A.
18. Shipyard rules follow A, the price is based on listPrice, and the new ship gets fit0. The carry-over is decided once (move, upgrade over fit0, or sell at 50 %) and shown through `shipOffer`.
19. The MarketRow and Legality shapes and the Summary G fields are frozen. `law.status` is read only as `.state`, the reason codes are listed once, and the test `eco-market-rows-shape` is added. Per-screen integration tests belong to F/G.
20. Resolved through the optional `world` on cargoUsed/cargoFree instead of a separate `cargoUsedWorld`. All C callers pass it.
21. sellItem now checks `not_docked` and `service` first.

## Part D — Law, missions and dialogue (WP-D)

WP-D owns nine DOM-free core modules, listed with their line budget (hard limit 1 000 per file):

| # | file | namespace | budget |
| --- | --- | --- | --- |
| 17 | `law.js` | `ST.law` | 900 |
| 18 | `missions-data.js` | `ST.missionsData` | 300 |
| 18a | `missions-gen.js` | `ST.missionsGen` (boards, templates, chains, threat scaling) | 800 |
| 19 | `missions.js` | `ST.missions` (accept, tick, onEvent, payout, sanitize; delegates board/spawn) | 800 |
| 19a | `missions-spawn.js` | `ST.missionsSpawn` (spawnFor, watch) | 450 |
| 20 | `dialogue-data.js` | `ST.dialogueData` (hail trees) | 950 |
| 20a | `dialogue-data-port.js` | adds `ST.dialogueData.PORT` (port trees) | 300 |
| 20b | `dialogue-vars.js` | `ST.dialogueVars` (var builders, D.4.5 formulas, effect appliers) | 800 |
| 21 | `dialogue.js` | `ST.dialogue` (engine) | 650 |

The loader order is the order of this table. All nine files are pre-registered in the module loader, in the kit's CORE list and in the guard lists (requests A2, M1). WP-D also owns `scripts/test-startrader-law.mjs`, `scripts/test-startrader-missions.mjs` and `assets/startrader/i18n/en/d.json`.

Ground rules for the whole part:
- Every random roll comes from an `ST.rng.stream` with the labels written below, so each result can be replayed.
- No WP-D function returns a display string.
- Dialogue applies every world effect itself (credits, cargo, law, rep, missions) through WP-C and WP-D functions.
- When a hail conversation ends, dialogue produces exactly one `Outcome` (D.4.4). Dialogue never calls `ST.simHails.apply`. WP-F's endComm calls it once per hail (request F1).

Common definitions used throughout this part:

- `size(hullId)` = `ST.hulls.get(hullId).size` (1..4).
- `base(id)` = `ST.goods.get(id).base`.
- `value(map)` = Σ qty × base(id).
- `round10(x)` = `Math.round(x / 10) * 10`.
- `round100(x)` = `Math.round(x / 100) * 100`.
- `jur` = the result of `ST.law.jurisdiction(world)`.
- `dps(item)` = `w.dmg × w.rate`, with `w = ST.equipment.get(item).weapon`. Ion weapons (`w.ion > 0`) count × 0.5. Secondary weapons are ignored.
- Strength: `S(hp, shield, dps) = (hp + shield) × (1 + dps / 20)`. This one formula is used for sim ents, the player's ship and catalogue hulls.
- `held(world, c, missionId)` = `world.player.cargo[c]?.mission?.[missionId] || 0`. These are the mission-marked units (request C2).
- Temper ids (request A1): `generous, greedy, shrewd, naive, hothead, jovial`.

---

### ST.law (law.js)

**Purpose.** Owns:
- the per-faction legal record, the crime table and witness gating;
- status, decay, fines, bribes and forged papers;
- docking permission, contraband and police scans;
- letters of marque and bounty claims;
- the single adapter to `ST.diplomacy.deed`.

**Public API**

```js
ST.law = {
  CRIMES,      // { [type]: CrimeDef }  (table D.1.1); CrimeDef = { type, witness: bool, rep: number }
  STATUSES,    // ['clean', 'offender', 'wanted', 'fugitive']
  status(world, factionKey) → LegalStatus,                                          // query
  //   LegalStatus = { state: 'clean'|'offender'|'wanted'|'fugitive', fine: int, bounty: int, crimes: int }
  //   clans, null and unknown keys → { state: 'clean', fine: 0, bounty: 0, crimes: 0 }
  record(world, factionKey) → { fine, bounty, crimes, last } (raw copy, zeros when absent),  // query
  crime(world, factionKey, type, opts) → CrimeResult,
  //   opts = { witnessed: bool, victimSurvived: bool, value: number = 0, victimHull: hullId|null,
  //            victimFaction: factionKey|null, paid: bool = false, mult: number = 1 }
  //   CrimeResult = { counted: bool, type, fine: int, bounty: int, prev: state, state, text: TextRef }
  onSimEvent(world, ev) → CrimeResult[],
  jurisdiction(world) → { factionKey: key|null, government, security: 0..5 },       // query
  payFine(world, factionKey) → { ok, paid: int, reason: TextRef|null },
  settle(world, factionKey, opts) → { ok, paid: int, debt: int, confiscated: {[id]: qty} },
  //   opts = { mult: number = 1, confiscate: bool = true, allowDebt: bool = false }
  bribeChance(government, state, security) → 0.02..0.97,                            // pure
  bribe(world, dock, opts) → { ok, cost: int, chance, text: TextRef },
  //   opts = { factionKey = owner of dock }; port bribes only (dialogue runs police bribes)
  forge(world, dock, factionKey) → { ok, cost: int, text: TextRef },
  forgeQuote(world, dock, factionKey) → { available: bool, cost: int },                // query
  canDock(world, dock) → { ok: bool, reason: TextRef|null, warn: TextRef|null },     // query
  contraband(world, factionKey, government) → { [commodityId]: 'restricted'|'illegal'|'embargo' },  // query
  scanChance(world, factionKey, security) → 0..1,                                    // query
  scan(world, factionKey, government, rng, opts) → ScanResult,                       // query, no mutation
  //   opts = { security = jur.security }
  //   ScanResult = { outcome: 'clean'|'hidden'|'found'|'forged', found: {[id]: qty}, hot: {[id]: qty},
  //                  hiddenSafe: {[id]: qty}, value: int, fine: int, bigBounty: int, forged: bool }
  decay(world, days) → void,
  hasMarque(world, factionKey, victimKey) → bool,                                     // query
  marqueQuote(world, dock, vsKey) → { ok, price: int, reason: TextRef|null },          // query
  buyMarque(world, dock, vsKey) → { ok, price: int, reason: TextRef|null },
  claimBounties(world, dock) → { ok, paid: int, reason: TextRef|null },
  addBountyClaim(world, factionKey, amount) → int,        // new total for that key; factionKey may be 'any'
  npcBounty(rng, role, hullId) → int,
  deed(world, kind, forKey, vsKey) → void                  // adapter to ST.diplomacy.deed (request B4)
};
```

**Rules**

1. **Crime table (D.1.1).**
   - `sz` = size(victimHull), with 1 when unknown.
   - `rep` is applied once per counted crime to the charged faction through `ST.player.addRep`.

   | type | fine | bounty | rep | needs witness |
   | --- | --- | --- | --- | --- |
   | `smuggling` | max(250, 2 × value) | value ≥ 20 000 ? round10(0.5 × value) : 0 | −min(10, 2 + floor(value/2500)) | no |
   | `scan_refusal` | 600 | 0 | −4 | no |
   | `bribery` | 1 000 | 0 | −3 | no |
   | `forgery` | 0 | round10(1.5 × restored) + 2 000 | −10 | no |
   | `hot_goods` | max(100, round10(0.5 × value)) | 0 | −3 | no |
   | `assault` | 0 | 800 × sz | −8 | yes |
   | `piracy` | 0 | 2 000 + round10(0.25 × value) | −12 | yes |
   | `murder` | 0 | 4 000 × sz | −20 | yes |
   | `attack_police` | 0 | 3 000 | −15 | yes |

   - **Repeat offenders:** bounty × (1 + 0.1 × min(crimes, 10)), where `crimes` is the count before this crime.
   - `opts.mult` multiplies fine and bounty.
2. **Witness rule.**
   - A "yes" crime counts only when `opts.witnessed || opts.victimSurvived`.
   - A "no" crime always counts.
   - A crime that does not count returns `counted: false` and changes nothing.
   - The witness test belongs to the sim (request E1): `witnessed` = a non-disabled ent with role `police`, `navy`, `trader` or `civ`, from a major faction, is within 3 000 units of the player or of the victim.
   - `victimSurvived` = the victim later docked or jumped out alive.
   - Dialogue charges "yes" crimes only through `Outcome.crime` (D.4.4), never through `crime()` directly (validated).
3. **Jurisdiction.**
   - In `onSimEvent`, a `crime` event is charged to `jur.factionKey` when that is a major faction.
   - It is also charged to `ev.victimFaction` with `mult: 0.5` when that is a different major faction.
   - Police and navy victims are always charged by their own faction with `mult: 1`.
   - Crimes against clan ents (`'g?-c?'` keys) are never crimes.
   - `jurisdiction(world)`:
     - `factionKey` = `ST.diplomacy.ownerKey(seed, ST.world.diplo(world), s)`, or null when the system is unclaimed.
     - `government` = the government of the system's dockable with the highest `pop` (ties go to the lowest body index), or `'anarchy'` when the system has none.
     - `security` = `ST.diplomacy.security(seed, state, s)`.
4. **Marque exemption.** `assault`, `piracy` and `murder` do not count for faction F when `hasMarque(world, F, ev.victimFaction)` is true. They still count for the victim's own faction and for neutral owners.
5. **Status** (`status` reads `player.legal[key]`):
   - `state` is chosen in this order:
     - `fugitive` if bounty ≥ 15 000.
     - `wanted` if 0 < bounty < 15 000.
     - `offender` if bounty = 0 and fine > 0.
     - `clean` otherwise.
   - `fine`, `bounty` and `crimes` are copied from the record. Every consumer reads `.state`. No `.level` field exists.
   - `crime()`:
     - sets `last = world.day` and increments `crimes`;
     - when the state crosses into `fugitive`, pushes news `startrader.law.news.fugitive {name, faction}`;
     - logs every counted crime through `ST.player.log` with `startrader.law.log.crime {crime, faction, fine, bounty}`, where `crime` is the nested TextRef `startrader.law.crime.<type>`.
   - `opts.paid: true` charges the fine at once (`ST.player.addCredits(world, −fine, 'fine', { allowDebt: true })`) instead of recording it.
6. **Decay** (`decay(world, days)`; WP-C calls it from `ST.world.advance`, request C6).
   - It iterates over whole days, at most 365 per call, and carries fractional days in `world.flags.lawDecayCarry`.
   - Per entry and day:
     - once `day − last ≥ 10`: bounty −= max(25, round(0.02 × bounty)), floored at 0;
     - once `day − last ≥ 45` and fine > 0: bounty += round10(1.5 × fine), fine = 0, last = day, log `law.log.fine_escalated`;
     - once fine = 0, bounty = 0 and `day − last ≥ 30`: the entry is deleted.
   - Marques with `until ≤ day` are deleted (log `law.log.marque_expired`).
   - Forgery flags older than 60 days are deleted.
7. **payFine.**
   - Requirements:
     - `world.loc.dock` must be `dock`, and the dock must have `services.admin`.
     - `jur.factionKey` must equal `factionKey`. Any other admin office also works, with a 10 % surcharge, when its owner is a different major faction.
   - Amount: the fine, plus round10(1.25 × bounty) when `wanted`.
   - Refusals:
     - `fugitive` is refused (`law.deny.fugitive_pay`).
     - When credits are short, it is refused (`law.deny.no_credits`). It never goes into debt.
   - Success: the entry is zeroed except `crimes`, rep +1, log `law.log.fine_paid`.
8. **Bribes.**
   - `bribeChance(gov, state, sec)` = base[gov] − 0.08 × max(0, sec − 2) − (wanted ? 0.15 : 0) − (fugitive ? 0.35 : 0), clamped to 0.02..0.97.
   - base: anarchy 0.95, pirate 0.95, corporate 0.60, monarchy 0.45, commune 0.25, democracy 0.20, theocracy 0.10, military 0.05.
   - `bribe(world, dock)` (port official):
     - Needs `services.admin`. The state must be `offender`, or `wanted` with bounty ≤ 10 000.
     - One attempt per dock per 5-day window (`world.flags['bribe.' + dockId] = floor(day/5)`).
     - Cost: offender max(200, round10(0.6 × fine)); wanted round10(0.4 × bounty). It needs credits ≥ cost.
     - Roll: `ST.rng.stream(seed, 'bribe', dockId, floor(day/5)).chance(p)`.
     - Success: pay the cost; offender fine → 0, or wanted bounty → round10(bounty / 2).
     - Failure: no money is taken, and `crime(world, key, 'bribery', {})` is recorded.
9. **Forged papers.**
   - `forgeQuote.available` when all of these hold:
     - `dock.services.blackMarket || gov ∈ {anarchy, pirate}`;
     - `factionKey` is a major faction other than the dock's owner;
     - `status(world, factionKey).state ≠ 'clean'`.
   - Cost = round10(1 500 + fine + 0.7 × bounty). It needs credits ≥ cost.
   - Effect:
     - `world.flags['forged.' + key] = bounty` and `world.flags['forgedDay.' + key] = day`;
     - the entry is zeroed;
     - log `law.log.forged`.
   - While the flag exists, each police scan by that faction detects the forgery with p = 0.15. That gives `outcome 'forged'`. Dialogue then calls `crime(.., 'forgery', { value: restored })` and deletes both flags.
10. **canDock** (checked in this order):
    - `gov === 'pirate'`: ok iff `rep(dock.clan) ≥ −30`, otherwise `law.deny.clan`.
    - `gov === 'anarchy'`: ok unless `rep(owner) ≤ −80` (`law.deny.hostile`).
    - Otherwise, with owner F (F null → ok) and `st = status(world, F).state`:
      - `fugitive` → `law.deny.fugitive`;
      - `rep(F) ≤ −50` → `law.deny.hostile`;
      - `wanted` and security ≥ 3 → `law.deny.wanted`;
      - `wanted` and security ≤ 2 → ok, `warn: law.warn.wanted`;
      - `offender` → ok, `warn: law.warn.fine`.
11. **Contraband** `(world, F, gov)`:
    - Illegal goods (`legal: 'illegal'`) are `'illegal'` unless gov ∈ {anarchy, pirate}.
    - Restricted goods are `'restricted'` when gov ∈ {democracy, monarchy, theocracy, military, commune}. Under `corporate` they are restricted only when `faction.ethos.law ≥ 0.75` (request B2).
    - Theocracy also lists `spirits` and `ai_cores` as `'illegal'`.
    - Embargo:
      - For each enemy E in `ST.diplomacy.enemiesOf(state, F)`, the two legal commodities with the highest `prod[economy of E.capital dock]` are `'embargo'` (ties go to `ST.goods.LIST` order), unless they are already listed.
      - Anarchy and pirate governments have no embargo.
    - `ST.economy.legality` must agree (request C7).
12. **scanChance** (WP-E rolls it once per police ent per 120 s):
    - It returns 1 for `wanted` and `fugitive`.
    - Otherwise: 0.15 + 0.08 × security + (offender ? 0.2 : 0) + (crimes ≥ 3 ? 0.1 : 0) + (contraband ∩ cargo non-empty && security ≥ 4 ? 0.15 : 0), capped at 0.9.
13. **scan.**
    - Only `rng` is used. Draw order: forged, then hidden, then visible contraband per commodity in `ST.goods.LIST` order, then hot.
    - **Hidden capacity:** H = `ST.ships.stats(world.player.ship).hidden` (request C3). Contraband units fill H first, highest base first. Hot units fill the rest.
    - **Forged:** p = 0.15. A hit gives `outcome 'forged'` and ends the scan.
    - **Hidden stash:** one roll, pH = clamp(0.10 + 0.06 × security + (wanted ? 0.15 : 0) + (crimes ≥ 3 ? 0.10 : 0), 0.05, 0.60). On a hit every hidden unit counts as visible.
    - **Visible contraband:** found with p = 0.95 per commodity (all units, mission-marked units included).
    - **Visible hot units:** found with p = 0.5 per commodity. They are confiscated without a fine.
    - **Result fields:**
      - `value` = value(found);
      - `fine` = the smuggling fine from D.1.1 (0 when nothing was found);
      - `bigBounty` = round10(0.5 × value) when value ≥ 20 000, else 0.
    - **Outcome:** `found` if any contraband was found; else `hidden` if any contraband stayed hidden; else `clean`.
14. **Settle** (surrender in space):
    - paid = round10(mult × (fine + bounty)).
    - Without `allowDebt` it fails when credits < paid. With it, it calls `ST.player.addCredits(world, −paid, 'settle', { allowDebt: true })`, and the returned `debt` is reported.
    - With `confiscate`, every contraband unit for `jur` and every hot unit is removed (`ST.player.removeCargo`, marked units included).
    - The entry is zeroed except `crimes`, rep +2, log `law.log.surrendered`.
15. **Letters of marque.**
    - **Conditions:**
      - docked at an admin office whose owner is A;
      - `ST.diplomacy.atWar(state, A, vsKey)`;
      - rep(A) ≥ 20;
      - `status(world, A).state === 'clean'`;
      - credits ≥ price.
    - **Price** = max(2 000, round100(5 000 − 30 × rep(A))).
    - **Duration** 60 days: `player.marque[A] = { vs, until: day + 60 }`. A faction grants at most one marque; buying again replaces it.
    - **hasMarque(F, V):** `marque[F]` exists, `vs === V`, `until > day`, and `atWar(F, V)` still holds. It is checked live, so a ceasefire voids the marque.
    - **Effects:**
      - the rule 4 exemption;
      - per player kill of a V ship: `addBountyClaim(A, PRIZE[sz − 1])` with PRIZE = [600, 1 500, 3 500, 8 000], rep(A) +1, and `deed(world, 'marque_kill', A, V)`;
      - any counted crime against A revokes the marque (`law.log.marque_revoked`).
16. **Bounty claims.**
    - Claims are stored in `player.claims` (request C1).
    - A `kill` event with `killer === sim.playerId` and `ev.bounty > 0` adds `addBountyClaim(jur.factionKey || 'any', ev.bounty)` and sets `stats.bounties += 1` (log `law.log.bounty_earned`).
    - `claimBounties`:
      - needs `services.admin`, and the owner's state must not be `wanted` or `fugitive`;
      - pays `claims[owner] + claims.any` and deletes both;
      - a payout ≥ 10 000 creates news `law.news.bounty_paid`.
17. **Rep from kills** (every player kill): `addRep(ev.victimFaction, −2 × sz)`; clan victims `addRep(clan, −3 × sz)`.
18. **npcBounty:**
    - pirates: round to 50 of [500, 1 400, 3 500, 8 000][sz − 1] × `rng.range(0.8, 1.5)`;
    - every other role: 0;
    - mission targets: × 3 (applied by the caller).
19. **deed(world, kind, forKey, vsKey).** It calls `ST.diplomacy.deed(seed, world.diplo[world.loc.g], kind, forKey, vsKey)` (request B4).
    - It returns silently when diplomacy or the faction is missing, or when forKey is not a major faction.
    - kinds: `marque_kill`, `privateer_done`, `envoy_done`, `rescue`.
    - B applies the per-epoch cap. This adapter is the only place WP-D touches `ST.diplomacy.deed`.

**Uses:**
- WP-A: `ST.rng.stream`, `ST.util.text`, `ST.util.clamp`, `ST.goods.get`, `ST.goods.LIST`, `ST.hulls.get`.
- WP-B: `ST.galaxy.dock`, `ST.galaxy.dockables`, `ST.factions.get`, `ST.diplomacy.ownerKey`, `ST.diplomacy.security`, `ST.diplomacy.atWar`, `ST.diplomacy.enemiesOf`, `ST.diplomacy.deed` (B addition).
- WP-C: `ST.world.diplo`, `ST.world.system`, `ST.ships.stats`, `ST.player.addCredits`, `ST.player.addRep`, `ST.player.rep`, `ST.player.removeCargo`, `ST.player.cargoQty`, `ST.player.log`, `ST.events.pushNews`.

---

### ST.missionsData (missions-data.js)

**Purpose.** Static mission templates, chain definitions and threat pools, as data only.

**Public API**

```js
ST.missionsData = {
  TYPES,      // ['courier','cargo_supply','passenger','bounty_hunt','smuggling_run','escort','rescue',
              //  'blockade_run','privateer','pirate_raid','recon']
  TEMPLATES,  // { [type]: Template }
  CHAINS,     // { missing_freighter, defector, relic_hunt }: { id, source, weight, minTech, needs, steps: Step[3], bonus, rep }
  POOLS       // { pirate: ['wasp','corsair','marauder'], navy: ['lancer','warden','bastion'],
              //   hunter: ['wasp','lancer'], guard: ['lancer','warden'] }
};
// Template = { type, source: 'cantina'|'admin', weight, minTech, govs: string[]|null, needs: null|'war'|'clan'|'shady',
//   minRep, allow: state[], hops: [lo, hi], sameSystem: bool, qty: [lo, hi]|null, reserve: int,
//   reward: { base, perHop, perUnit, perFoe, perLeaderSize }, slack: [lo, hi], minDays, rep: { ok, fail },
//   collateral: bool, giver: 'giver'|'official'|'pirate'|'merchant', art: eventId|null,
//   threat: null | { pool, min, max, maxRatio, when: 'always'|'vip'|'trap'|'ambush' } }
// Step = { type (one of TYPES, run with that type's rules), reward, overrides: {…template fields} }
```

**Rules**

1. **Template table** (binding). A hop counts as 100 galaxy units. `perUnit` multiplies qty × base(cargo). `threat` gives the pool, the min–max units, `maxRatio` and when the threat applies.

| type | src | w | minTech | govs / needs | allow | hops | qty | reserve | reward | slack | minDays | rep ok/fail | collat. | threat |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| courier | cantina | 10 | 0 | any | clean, offender | 1–5 | — | 0 | 300 + 260/hop | 1.6–2.6 | 3 | +2/−4 | no | — |
| cargo_supply | cantina | 8 | 1 | any | not fugitive | 1–4 | 5–40 | 0 | 200 + 150/hop, perUnit 1.25 | 2.0–3.5 | 4 | +3/−5 | no | — |
| passenger | cantina | 7 | 2 | pop ≥ 3 | clean, offender | 1–6 | 1–4 persons | 2 | 400 + 300/hop + 150/person; vip (20 %) × 1.5 + 400/foe | 1.4–2.4 | 3 | +2/−5 | no | pirate 1–2, 2.0, vip |
| bounty_hunt | admin | 6 | 2 | not pirate/anarchy | clean | 0–4 | — | 0 | 1 500 + 300/hop + 2 500 × size(leader) + 600/wing | 2.5–4.0 | 6 | +4/−3 | no | pirate 1–3, 2.0, always |
| smuggling_run | cantina | 6 | 0 | needs shady | any | 1–4 | 4–20 | 0 | 400 + 400/hop, perUnit 0.9 | 1.5–2.5 | 3 | clan +5/−8 | yes | — |
| escort | admin | 5 | 1 | traffic ≥ 1 | clean | same system | — | 0 | 900 + 400/foe | — | 1 | +4/−6 | no | pirate 2–4, 2.0, ambush |
| rescue | admin | 4 | 1 | not pirate | clean, offender | 0–3 | 1–3 persons | 2 | 1 200 + 350/hop | 2.0–3.0 | 4 | +5/−3 | no | pirate 1–2, 2.0, trap (25 %) |
| blockade_run | admin | 3 | 2 | needs war | clean | 1–3 | 10–30 | 0 | 3 000 + 500/hop + 300/foe, perUnit 0.6 | 1.5–2.0 | 4 | +8/−6 | yes | navy 2–3, 1.667, always |
| privateer | admin | 3 | 2 | needs war, minRep 10 | clean | 1–4 | N 3–6 kills | 0 | 1 200 per kill | — | 12 | +6/−4 | no | — |
| pirate_raid | cantina | 6 | 0 | govs pirate, anarchy; needs clan | any | 0–3 | — | 0 | 2 500 + 300/hop + 400/guard | 2.0–4.0 | 5 | clan +8/−6 | no | guard 1–3, 1.667, always |
| recon | admin | 4 | 1 | any | clean, offender | 1–5 | 3 waypoints | 0 | 700 + 300/hop + 300/waypoint | 2.0–3.0 | 4 | +3/−3 | no | — |

- `needs shady` = `services.blackMarket` or gov ∈ {anarchy, pirate, corporate, monarchy}.
- blockade_run's min is 3 when security(target) ≥ 4.

2. **Cargo choice.**
   - `cargo_supply`: a legal commodity with `cons[to.economy] ≥ 2`, weight `cons`.
   - `smuggling_run`: an illegal or restricted commodity that is contraband at the destination (weights: illegal 3, restricted 1).
   - `blockade_run`: one of `medicine, munitions, alloys, fuel_cells`.
   - qty is clamped to max(4, hull cargo of the player's ship − 2) at generation.
3. **Chains.** At most one chain offer per board, only while no chain is active. Each step runs under its type's rules and its threat row.
   - **missing_freighter** (cantina, w 2, minTech 3):
     1. `recon` with mrole `wreck` (find and board the wreck, 1–3 hops), 2 500.
     2. `bounty_hunt` (pirate pool, min 2, max 3, leader at least `corsair`, in a system with security ≤ 2 within 3 hops of the wreck), 5 000.
     3. `rescue` (crew held near an asteroid or the outermost body, same system or a neighbour; return to the original `from`), 8 000.
     - Bonus 5 000; rep +5 per step and +10 at the end.
   - **defector** (admin, w 1, needs a faction pair with relation ≤ −20):
     1. `courier` (pick up at dock A of the hostile faction; completes on docking at A), 3 000.
     2. `passenger` (A → dock B of the giver's faction, 2–4 hops; on every arrival a 40 % chance of the hunter pool, 1–2 units, faction A), 4 000.
     3. `courier` (debrief at the giver's capital), 10 000.
     - At the end: giver +12, A −12.
   - **relic_hunt** (cantina, w 1, needs `blackMarket`):
     1. `cargo_supply` (3 `forbidden_relics` to a fence at dock B, 1–3 hops), 2 000.
     2. `smuggling_run` (1 sealed relic, given and marked, to dock C with security ≥ 3), 6 000.
     3. `bounty_hunt` (double-cross: pirate pool 1–2 of the clan in C's system; return to C), 9 000.
     - At the end: clan +6.

**Uses:** none (data only).

---

### ST.missionsGen (missions-gen.js)

**Purpose.** Deterministic board generation: offer count, template choice, destinations, deadlines, threat scaling against the player's ship, rewards, givers and chain steps.

**Public API**

```js
ST.missionsGen = {
  board(world, dock) → Mission[],                       // implementation behind ST.missions.board
  nextStep(world, mission) → Mission|null,              // chain step k+1, state 'active'
  playerStrength(world) → number,                       // S of world.player.ship
  npcStrength(hullId) → number,                         // S of a hull with the reference NPC fit
  group(rng, pool, P, opts) → { hulls: hullId[], str: number, ratio: number, ok: bool },
  //   opts = { min, max, maxRatio = 2, leaderMin: hullId|null }
  travelDays(galaxy, a, b) → number                     // a, b = systemId
};
```

**Rules**

1. **Board stability.**
   - window = floor(world.day / 5); rng = `ST.rng.stream(seed, 'board', dock.id, window)`.
   - When `boards[dock.id]` is missing or its `day !== window × 5`, the board is regenerated. Otherwise the stored offers are returned.
   - At most 8 boards are stored; the oldest `day` is evicted.
   - Offer id = `dock.id + ':' + window + ':' + index`.
   - Every regeneration drops offers whose id is in `world.missions.taken` (rule 9).
   - Same seed, dock, window and player strength → deep-equal offers. The next window gives different ones.
2. **Count.**
   - n = 0 without `cantina` and without `admin`.
   - Otherwise n = clamp(round(1 + pop/2) + cantina + admin + (tech ≥ 6) − (security = 0 && gov ≠ pirate) + rng.int(2), 2, 9), with booleans counted as 1/0 (request B1).
   - The chain roll happens first: 15 %, when no chain is active and the chain's conditions hold.
   - Each slot then picks a template by weight among those whose source service exists and whose conditions hold. It gets at most 3 tries. A try fails when no destination is found or the threat check (rule 5) fails.
   - Slots whose 3 tries all fail stay empty. The count can therefore fall below 2; `missions-board-count` checks ≥ 2 only for a reference ship (sparrow).
3. **Destinations.**
   - Candidate systems come from `ST.galaxy.systemsNear(galaxy, s, hops[1] × 100)` with distance ≥ hops[0] × 100. `hops 0` allows the system itself.
   - The dock is drawn from `ST.galaxy.dockables(system)`. It must differ from `from` and may not be a pirate haven, except for smuggling and raid.
4. **Travel and deadline.**
   - d = `ST.routes.distance(galaxy, a, b)`; hops = max(1, ceil(d / 100)).
   - travelDays = hops × (`ST.routes.jumpDays(d / hops)` + 0.5) + 0.5; a same-system mission takes 0.5.
   - deadline = round1(day + max(minDays, travelDays × rng.range(slack))).
5. **Threat scaling** (binding; replaces "target from reward").
   - **Player strength:** P = `playerStrength(world)` = S(stats.hp, stats.shield, Σ dps(item) over the non-null `fit.primary` and `fit.turret` items), with `stats = ST.ships.stats(world.player.ship)` (request C3: maximum hp and shield). P is taken once, when the board is generated.
   - **Hull strength:** `npcStrength(h)` = S(hull.hp, hull.shield, slots.primary × dps('pulse_laser') + slots.turret × dps('gun_turret')). Results are cached per hull id.
   - **`group(rng, pool, P, opts)`:**
     - T = P × rng.range(0.8, 1.25). The pool is sorted by npcStrength, ascending.
     - leader = the strongest pool hull with str ≤ T and index ≥ index(leaderMin); when none qualifies, the hull at index(leaderMin), or pool[0].
     - Then, while units < max and (units < min or total + str(pool[0]) ≤ 1.1 × T): add the strongest pool hull with str ≤ max(T − total, str(pool[0])).
     - ratio = total / P; `ok` = ratio ≥ 0.5 && ratio ≤ maxRatio && units ≥ min.
   - A template with `threat.when 'always'`, a rolled vip (20 %), a rolled trap (25 %) or an escort ambush runs `group` at generation. When `!ok`, the try fails.
   - The result is stored in `data.foes` (hulls, leader first), `data.foeStr`, `data.ratio` and `data.tier` (the leader's pool index).
   - pirate_raid and blockade_run use maxRatio 1.667: they are offered only when P ≥ 0.6 × the group.
   - Neutral patrols (recon, smuggling) and privateer prey are not threats and are not scaled.
   - Chain steps take P when the step is created (`nextStep`).
6. **Reward.**
   - raw = (base + perHop × hops + perUnit × qty × base(cargo) + perFoe × (foes − 1) + perLeaderSize × size(leader) + persons/waypoints extras) × danger × rush × repMul × rng.range(0.92, 1.08).
   - danger = 1 + 0.1 × (5 − security(target)) + (`ST.diplomacy.frontline` ? 0.3 : 0).
   - rush = 1 + 0.25 × (3 − slack used).
   - repMul = 1 + clamp(rep(faction), 0, 100) / 250.
   - reward = clamp(round10(raw), 100, 250 000).
   - The reward is computed after `group`; the hulls are drawn first.
   - `data.danger` (the risk shown) = clamp(round(0.5 × (5 − security) + 2 × (data.ratio || 0)) + (frontline ? 1 : 0), 0, 5).
   - `data.bounty` (bounty_hunt) = `ST.law.npcBounty(rng, 'pirate', leader) × 3`.
7. **Givers.**
   - `ST.npc.make(ST.rng.stream(seed, 'giver', id), role, { faction })`: admin offers use `official`, pirate raids `pirate`, others `giver`.
   - Mission `faction` = the dock owner's key. Smuggling and raid use `dock.clan`, else the galaxy's first clan.
   - `data.envoy` = the owner key of `to` when the type is `courier` and both docks are owned by different major factions, else omitted.
8. **nextStep(world, m):**
   - rng `ST.rng.stream(seed, 'chain', m.data.chain.key, k + 1)`;
   - id = `m.data.chain.key + ':' + (k + 1)`;
   - the step is built with its Step overrides and the rules above;
   - null when no destination or threat check succeeds (the chain then ends with no fail penalty, log `mission.log.chain_lost`).
9. **taken.**
   - `world.missions.taken: { [offerId]: day }` (request C1).
   - Pruning happens on every `board()` call: entries whose window part (the second `:` field) is < the current window are deleted. When more than 200 remain, the oldest days go first.

**Uses:**
- WP-A: `ST.rng.stream`, `ST.util.text`, `ST.util.clamp`, `ST.goods.get`, `ST.goods.LIST`, `ST.hulls.get`, `ST.equipment.get`.
- WP-B: `ST.galaxy.galaxy`, `ST.galaxy.system`, `ST.galaxy.dock`, `ST.galaxy.dockables`, `ST.galaxy.systemsNear`, `ST.galaxy.parseId`, `ST.routes.distance`, `ST.routes.jumpDays`, `ST.factions.list`, `ST.factions.get`, `ST.diplomacy.ownerKey`, `ST.diplomacy.security`, `ST.diplomacy.traffic`, `ST.diplomacy.atWar`, `ST.diplomacy.enemiesOf`, `ST.diplomacy.relation`, `ST.diplomacy.frontline`.
- WP-C: `ST.world.diplo`, `ST.world.galaxy`, `ST.npc.make`, `ST.ships.stats`, `ST.player.rep`.
- WP-D: `ST.law.contraband`, `ST.law.npcBounty`, `ST.missionsData`.

---

### ST.missions (missions.js)

**Purpose.** The public mission API: accept, abandon, tick, event-driven progress, payout and penalties, cargo reservation, dialogue grants and save sanitising. Board and spawn calls delegate to `ST.missionsGen` and `ST.missionsSpawn`.

**Public API**

```js
ST.missions = {
  MAX_ACTIVE: 6,
  board(world, dock) → Mission[],                  // = ST.missionsGen.board
  accept(world, dock, missionId) → { ok, reason: TextRef|null, mission: Mission|null },
  abandon(world, missionId) → { ok, penalty: { rep, credits } },
  tick(world) → Mission[],                         // missions failed by deadline in this call
  onEvent(world, event) → { changed: Mission[], msgs: TextRef[] },
  watch(world, sim) → { specs: ShipSpec[], msgs: TextRef[] },     // = ST.missionsSpawn.watch
  active(world) → Mission[],                       // query, state 'active' or 'ready'
  describe(world, mission) → MissionView,          // query
  spawnFor(world, sim) → ShipSpec[],               // = ST.missionsSpawn.spawnFor; WP-E calls it once per Sim
  reserved(world) → int,
  grant(world, mission) → { ok, reason: TextRef|null },
  sanitize(missions, world) → World['missions']    // pure; never throws
};
// Mission (Part 0) fields: id, type, giver: NpcRef, from, to, targetSystem, cargo, qty, reward, deadline,
//   faction, state: 'offered'|'active'|'ready'|'done'|'failed', progress, data: MissionData
// MissionData = { tpl, accepted: day|null, reserve, collateral, given, persons, targets, kills, vs,
//   waypoints: bodyId[], seen: bodyId[], trap: bool, vip: bool, foes: hullId[], foeStr, ratio, tier,
//   ambushed: bool, bounty, envoy: factionKey, chain: { id, key, step }|null, marqueGranted: bool,
//   danger: 0..5, lock: TextRef|null }   (unused fields are omitted, never undefined)
// MissionView = { title: TextRef, brief: TextRef, objective: TextRef, giver: NpcRef, art: string|null,
//   reward: int, collateral: int, deadline: day, daysLeft: number, dest: { systemId, dockId, name }|null,
//   risk: 0..5, foes: hullId[], state, lock: TextRef|null, cargo: { id, qty }|null, chain: { id, step, of: 3 }|null }
// ShipSpec (binding for ST.sim.spawn, request E3) = { role, hull, faction: key|null, name: string|null,
//   npc: NpcRef|null, at: { kind: 'body'|'belt'|'jump'|'near'|'dock', id: bodyId|null, dist },
//   stance: 'hostile'|'neutral'|'friendly', ai: { state, dest: { kind: 'body'|'jump', id }|null },
//   disabled: bool, cargo: { [id]: qty }, bounty: int, group: string|null, flags: { mission, mrole } }
```

**Rules**

1. **Accept fails when:**
   - `active.length ≥ 6` (chain steps 2–3 are exempt);
   - `status(world, faction).state ∉ allow`;
   - rep(faction) < minRep;
   - `ST.ships.cargoFree(world.player) < reserve + given qty`;
   - the id is not on the board or is in `taken`.

   On success:
   - state `active`, `data.accepted = day`;
   - the mission moves to `world.missions.active` and `taken[id] = day`;
   - log `mission.log.accept`.
2. **Given cargo** (smuggling, blockade, relic step 2):
   - `ST.player.addCargo(world, cargo, qty, 0, 0, { mission: id })` adds units marked in `player.cargo[c].mission[id]` (request C2); `data.given = qty`.
   - Markets refuse to buy marked units (reason `mission_cargo`, request C2).
   - collateral = round10(1.5 × qty × max(base(cargo), k)), where k = `ST.economy.bestKnown(world, cargo, 'sell')?.price || 0`. It is shown in `MissionView.collateral` before accepting.
3. **privateer:** when no marque from `faction` exists, `player.marque[faction] = { vs, until: deadline }` and `data.marqueGranted = true`.
4. **State machine:**
   - `offered → active` (accept);
   - `active → ready` (objective met, for types with a turn-in);
   - `active|ready → done`;
   - `active|ready → failed`.
   - `done` and `failed` are terminal and are removed from `active` in the same call. `world.missions.done += 1` on done.
5. **Completion per type:**
   - courier, passenger: `docked` at `to`.
   - cargo_supply: `docked` at `to` with `cargoQty ≥ qty`; removes qty unmarked units.
   - smuggling_run, blockade_run: `docked` at `to` with `held(c, id) ≥ given`; removes the marked units.
   - escort: sim `dock`/`jumpout` of mrole `escortee`; done at once.
   - bounty_hunt: player `kill` of mrole `target` → ready.
   - rescue: `board` of mrole `survivor` → ready (the reserve now holds the crew).
   - recon: `waypoints ⊆ seen` → ready. In missing_freighter step 1: `board` of mrole `wreck` → ready.
   - privateer: a player `kill` with `victimFaction === data.vs` (any system) increments `kills`; `kills ≥ targets` → ready.
   - pirate_raid: `kill` of mrole `convoy_lead`, or a `crime` event of type `piracy` with that `victimId` → ready.
   - Turn-in of ready missions: `docked` at `to` (`to = from` for bounty, rescue, recon, privateer, raid), or any admin dock owned by `faction` (bounty, recon, privateer).
6. **Payout:**
   - Always: `ST.player.addCredits(world, reward, 'mission')`, `addRep(faction, rep.ok)`, `stats.missions += 1`, log `mission.log.done`.
   - smuggling: the rep goes to the clan.
   - blockade: the blockading faction −5.
   - privateer: vs −10, plus `ST.law.deed(world, 'privateer_done', faction, vs)`.
   - courier with `data.envoy`: `ST.law.deed(world, 'envoy_done', faction, data.envoy)`.
   - Chain step k < 3: `ST.missionsGen.nextStep` is pushed at once.
   - Last chain step: also pays `bonus`, applies the chain rep and pushes news `mission.news.chain.<id>`.
7. **onEvent** event shapes:
   - World events (WP-C, request C5): `{ type: 'docked', dockId }`, `{ type: 'launched', dockId }`, `{ type: 'arrived', systemId }`.
   - Sim events forwarded by WP-F: `kill`, `explode`, `board`, `dock`, `jumpout`, `crime`, `scoop`.
   - Unknown types are ignored. The function never throws on missing fields.
8. **Failure.**
   - Triggers:
     - `tick` with `day > deadline`;
     - escortee `explode`/`kill`;
     - bounty target killed with `killer !== playerId`;
     - smuggling/blockade with `held(c, id) < given` at any `docked`, `arrived` or `tick` (confiscated, jettisoned or lost);
     - survivor `explode`;
     - abandon.
   - Effects:
     - `addRep(faction, rep.fail)`;
     - collateral: `ST.player.addCredits(world, −collateral, 'collateral', { allowDebt: true })`, where a shortfall becomes `player.debt` (request C4);
     - any remaining marked units are removed (`ST.player.removeCargo(world, c, n, { mission: id })`);
     - a granted marque is deleted;
     - log `mission.log.fail`.
   - A failed chain step ends the chain.
9. `reserved(world)` = Σ `data.reserve` over active missions (passenger 2 per mission, rescue 2 once ready, else 0). WP-C adds it to `cargoUsed` (request C3).
10. **describe:**
    - names come from `ST.galaxy.dock` and `body`;
    - risk = `data.danger`, foes = `data.foes || []`;
    - `lock` is set when `accept` would fail for status or rep reasons (`mission.lock.status`, `mission.lock.rep`, `mission.lock.cap`, `mission.lock.space`).
11. **grant(world, m)** (dialogue smuggler package):
    - fails under the same accept rules (except the board check) with reasons from rule 1;
    - assigns id `'grant:' + floor(day × 24) + ':' + n`;
    - applies rules 2 and 3 and `taken`.
12. **sanitize(missions, world)** (called by `ST.save.import`, request C8):
    - It returns a new object `{ active, boards, done, taken }`.
    - Caps:
      - `active` ≤ 8 missions (6 + 2 chain steps);
      - `boards` ≤ 8 with ≤ 9 offers each;
      - `taken` ≤ 200 entries with finite numeric days.
    - Per mission, anything not matching is dropped:
      - `type ∈ TYPES`, `state` valid;
      - `reward` integer 0..250 000, `collateral` 0..500 000, `qty` 0..500;
      - `deadline` finite;
      - ids match `^g\d+-s\d+-b\d+$` or the offer/grant patterns;
      - strings ≤ 64 chars;
      - `data.foes` only known hull ids (≤ 4);
      - commodities known.
    - `done` = a non-negative integer. A non-object gives `{ active: [], boards: {}, done: 0, taken: {} }`.

**Uses:**
- WP-A: `ST.rng.stream`, `ST.util.text`, `ST.util.clamp`, `ST.goods.get`, `ST.goods.LIST`, `ST.hulls.get`.
- WP-B: `ST.galaxy.dock`, `ST.galaxy.body`, `ST.galaxy.parseId`, `ST.factions.get`.
- WP-C: `ST.ships.cargoFree`, `ST.economy.bestKnown`, `ST.player.addCredits`, `ST.player.addCargo`, `ST.player.removeCargo`, `ST.player.cargoQty`, `ST.player.addRep`, `ST.player.rep`, `ST.player.log`, `ST.events.pushNews`.
- WP-D: `ST.law.status`, `ST.law.deed`, `ST.missionsGen.*`, `ST.missionsSpawn.*`.

---

### ST.missionsSpawn (missions-spawn.js)

**Purpose.** Turns active missions into ShipSpecs: once when a Sim is created, and at 1 Hz for proximity triggers (recon sighting, escort ambush, rescue trap).

**Public API**

```js
ST.missionsSpawn = {
  spawnFor(world, sim) → ShipSpec[],
  watch(world, sim) → { specs: ShipSpec[], msgs: TextRef[] }
};
```

**Rules**

1. **spawnFor** covers missions with `targetSystem` equal to the sim system or `to` in this system, plus escorts launched from the current dock.
   - Randomness: `ST.rng.stream(seed, 'spawn', id, systemId, floor(day × 24))`.
   - Every spec carries `flags { mission: id, mrole }`. Hostile foes use exactly `data.foes`.

   | type | specs |
   | --- | --- |
   | bounty_hunt | foes[0] mrole `target`, bounty = data.bounty; the rest mrole `wing`; at belt (or outermost body, dist 1 500), ai patrol, hostile, group = id |
   | escort | 1 trader (`mule` reward < 1 200, `packhorse` < 2 500, else `caravel`) at dock `from`, ai travel to dest, friendly, mrole `escortee` (ambush via watch) |
   | rescue | 1 `civ` `mule`, disabled, at target body dist 900, mrole `survivor` (trap via watch) |
   | blockade_run | foes as the blockader's navy at the `to` body dist 2 500, ai patrol, hostile, mrole `blockade` |
   | privateer | 2 traders of `vs` at jump, travel to a dock, neutral, mrole `prey` |
   | pirate_raid | `packhorse` mrole `convoy_lead` with 30 units of 2 commodities of base ≥ 200, plus foes (guard pool) of the owner, mrole `convoy_guard`; group `'convoy-' + id`, at jump, travel to a dock |
   | recon | 30 % when the system owner is hostile to `faction`: 2 `lancer` neutral at waypoint 2, mrole `patrol` |
   | smuggling_run | 50 % in the `to` system: 1 `lancer` of the owner at the `to` body dist 2 000, neutral, mrole `patrol` |
   | passenger (vip) | foes at jump, hostile, role `hunter`, mrole `ambush` |
   | chain | wreck: disabled `mule` mrole `wreck`; defector hunters: 40 % on each `arrived`, foes (hunter pool) of faction A, hostile, mrole `ambush` |

2. **watch** (WP-F calls it every 60 ticks):
   - recon: a waypoint is seen when the player is within body r + 1 200 of it.
   - escort ambush: once the escortee has covered ≥ 45 % of the start→dest distance and `!ambushed`, return `data.foes` as pirates at `near` dist 3 000, hostile, mrole `ambush`, and set `ambushed = true`.
   - rescue trap: when `data.trap` holds and the player is within 2 000 of the survivor, return `data.foes` at `near` 1 500, once.
   - Messages use `mission.msg.*`.
3. Specs always have a valid hull, role ∈ Ent roles, a valid `at.kind` and `flags.mission`.

**Uses:**
- WP-A: `ST.rng.stream`, `ST.util.text`, `ST.hulls.get`.
- WP-B: `ST.galaxy.system`, `ST.galaxy.parseId`, `ST.diplomacy.relation`.
- WP-C: `ST.world.diplo`.
- WP-D: `ST.missions.active`.
- WP-E: `ST.sim.player`, `ST.sim.ent`.

---

### ST.dialogueData (dialogue-data.js, dialogue-data-port.js)

**Purpose.** The conversation trees as data. `dialogue-data.js` holds the hail trees and `HAIL_TREE`; `dialogue-data-port.js` adds `PORT`.

**Public API / format**

```js
ST.dialogueData = { TREES: { [treeId]: Tree }, PORT: { bartender: Tree, official: Tree }, HAIL_TREE };
// HAIL_TREE: { pirate:'pirate_demand', police:'police_scan', trader:'trader_greet', distress:'distress',
//   derelict:'derelict', hunter:'hunter', navy:'navy_warning', smuggler:'smuggler_offer',
//   player: { board:'boarded', trader:'trader_greet', police:'hail_police', pirate:'hail_pirate', '*':'hail_generic' } }
Tree   = { id, scene: eventId|null, vars: string[], start: [{ if?: Cond, to: nodeId }],
           abort: Branch|null /* applied by ST.dialogue.close when not done */, nodes: { [nodeId]: Node } }
Node   = { mood: 0..3, tempered?: bool, scene?: eventId, textVar?: varName, params?: varName[],
           enter?: Effect[], auto?: [{ if?: Cond, to }], choices: Choice[] }     // choices [] = terminal
Choice = { id, text?: 'c.<shared>'|undefined, if?: Cond, enable?: Cond, hint?: hintName,
           effects?: Effect[], to?: nodeId|null, roll?: { p: varName|number, ok: Branch, fail: Branch },
           pick?: [{ w: number, if?: Cond, effects?: Effect[], to }] }
Branch = { effects?: Effect[], to: nodeId|null }
Cond   = { any?: Cond[], not?: Cond, credits?: varName|number, cargo?: true, contraband?: true,
           state?: state[], temper?: temper[], ratioMin?: n, ratioMax?: n, repMin?: n, repMax?: n,
           security?: [lo, hi], scanner?: tier, var?: varName, varIs?: { name: value }, has?: commodityId,
           fuel?: n, free?: varName|number, flag?: name, entFlag?: name, lawful?: bool }     // all AND-ed
Effect = { pay: v } | { gain: v } | { give: 'demandCargo' } | { buy: 'some'|'all' } | { take: 'all'|'some' }
       | { fuel: n } | { remove: id } | { rep: n, who: 'npc'|'owner'|'clan' } | { lawCrime: noWitnessType, value?: v, paid?: bool }
       | { settle: mult, debt?: bool } | { scan: true } | { forge: true } | { payFine: true } | { bribePort: true }
       | { rumour: true } | { grant: 'package' } | { out: Partial<Outcome> } | { deed: kind } | { news: key }
       | { log: key } | { flag: name, value } | { stat: 'piracy' }       // v = number or var name
```

**Rules**

1. **Trees and nodes** (binding; † = terminal; T = tempered). The abort column is applied when the comm is closed before `done`.

| tree | nodes | abort |
| --- | --- | --- |
| `pirate_demand` | `friendly`† (clan rep ≥ 30) · `demand` T (cargo mode: pay/surrender/bluff/call_help/flee/fight) · `toll` T (pay/bluff/call_help/flee/fight) · `paid`† · `double` T (pay/fight/flee) · `surrendered`† · `bluff_ok`† · `bluff_fail`† · `help_coming`† · `help_none`† · `fled`† · `fight`† | attack, delay 0 |
| `police_scan` | `fugitive`† · `wanted` (surrender/bribe/run/fight) · `request` (comply/bribe/run/fight) · `scanning` (auto by `scan.outcome`) · `clean`† · `hidden_ok`† · `found` (pay_now/pay_later) · `forged` (auto → `wanted`) · `bribed`† · `bribe_fail` (comply/run/fight) · `surrendered`† · `ran`† · `fight`† | `scan_refusal` + attack delay 3 (`fugitive`: attack) |
| `trader_greet` | `greet` T (trade/demand/bye) · `offer` (buy_some/buy_all/back/bye) · `bought`† · `help` T (give/refuse/demand) · `thanks`† · `refused`† · `demand` (auto by reaction) · `comply`† · `flee`† · `fight`† | leave |
| `distress` | `call` (help/scan/ignore) · `scanned_ok` (help/ignore) · `scanned_trap` (help/ignore) · `rescued`† · `trap`† · `ignored`† | leave |
| `derelict` | `found` (board/report/leave) · `salvage`† · `survivors`† · `empty`† · `booby`† · `reported`† · `left`† | none |
| `boarded` | `aboard` T (take_all/take_some/leave) · `empty`† · `taken_all`† · `taken_some`† · `left`† · `rescue_crew`† · `wreck_log`† | none |
| `hunter` | `mistaken`† · `claim` T (payoff/bluff/fight/flee) · `paid`† · `bluff_ok`† · `bluff_fail`† · `fight`† | attack, delay 0 |
| `navy_warning` | `hostile`† · `ally`† · `warning` (comply/papers/refuse) · `cleared`† · `warning2` (comply/refuse) · `complied`† · `refused`† | warn 90 s / 6 000 |
| `smuggler_offer` | `pitch` T (buy/carry/report/decline) · `bought`† · `deal`† · `reported`† · `declined`† | leave |
| `hail_police` | `surrender_offer` (surrender/bye) · `reminder`† · `chat`† · `surrendered`† | none |
| `hail_pirate` | `friendly` (buy_passage/bye) · `taunt` T (offer_toll/threaten/bye) · `passage`† · `paid`† · `bluff_ok`† · `bluff_fail`† | none |
| `hail_generic` | `hello` T † | none |
| PORT `bartender` | `greet` T (rumour/fixer/bye) · `rumour` (more/bye; `textVar: 'rumour'`) · `no_rumour`† · `fixer` (forge/bye) · `forged`† · `bye`† | — |
| PORT `official` | `greet` (pay_fine/bribe/bye) · `paid`† · `bribe_ok`† · `bribe_fail`† · `no_need`† · `bye`† | — |

2. **Effects per choice** (binding). "out" means the field is merged into the conversation's single Outcome (D.4.4). Every `{pay: v}` choice carries `enable: { credits: v }` with hint `no_credits` (validated).
   - **Pirate**
     - pay: `{pay:'toll'}`, rep clan +1. Then pick `paid` (0.85, or 1.0 when not greedy) or `double` (0.15, greedy only). `paid` → out `action 'leave'`.
     - surrender: `{give:'demandCargo'}`. Dialogue removes the cargo from the player; out `jettison` = those lots and `action 'leave'`.
     - bluff: roll `pBluff`. ok → out `action 'flee'`. fail → out `action 'attack', delay 0`.
     - call_help: enabled when security ≥ 1 (hint `no_police`); roll `pHelp`. ok → out `reinforce` and `action 'attack'`. fail → out `action 'attack'`.
     - flee: out `attack, delay 3`. fight: out `attack, delay 0`.
   - **Police**
     - comply → `scanning`, `enter: {scan:true}`. Dialogue runs `ST.law.scan` and removes found and hot units itself; out `action 'hold', hold 4`.
     - `found`: auto → `wanted` when `bigBounty > 0` (after `{lawCrime:'smuggling', value:'scanValue'}`).
       - pay_now: enabled iff credits ≥ `scanFine` (hint `no_credits`): `{lawCrime:'smuggling', value:'scanValue', paid:true}`.
       - pay_later: always available: the same without `paid`.
     - forged: `{lawCrime:'forgery'}` → `wanted`.
     - bribe: enabled when credits ≥ `bribeCost`; roll `pBribe`. ok → `{pay:'bribeCost'}`, out `leave`. fail → `{lawCrime:'bribery'}` → `bribe_fail`.
     - run: `{lawCrime:'scan_refusal'}`, out `attack, delay 3`. fight: `{lawCrime:'scan_refusal'}`, out `attack, delay 0`.
     - wanted surrender: always enabled (not for fugitives): `{settle:1, debt:true}`; a shortfall becomes debt; out `leave`.
     - wanted bribe: only when bounty ≤ 10 000; cost round10(0.5 × bounty).
   - **Trader**
     - buy: `{buy}` → `ST.player.addCargo(world, id, n, n × price, 0)` + `{pay}`; out `take {[id]: n}`.
     - give: `{fuel:-1}` or `{remove:'medicine'}`, `{gain:'helpReward'}`, rep npc +3.
     - refuse: rep npc −1.
     - demand → `comply`: out `npcJettison` (50 % of its cargo by value, hot, collector the player), out `crime {crime:'piracy', value}`, `{stat:'piracy'}`, rep clan +2, out `flee`.
     - demand → `flee`: out `flee`. demand → `fight`: out `attack`.
   - **Distress**
     - help, when `trap`: out `spawn` (specs from `group(pirate pool, str(player), {min 1, max 2 + (security ≤ 1), maxRatio 2})` at `near` 1 500, mrole `trap`), `stance 'hostile'`, `action 'attack'`.
     - help, otherwise: `{gain:'reward'}` (round10(range(400, 1 200))), rep owner +4, `{deed:'rescue'}`, news `dlg.news.rescue`, out `despawn`.
     - scan: enabled when scanner ≥ 2, once. It shows the truth with p = 0.75.
   - **Derelict** (npc null; art `event-derelict`)
     - board: pick one of:
       - salvage 55: out `npcJettison` (2–3 pods of 3–12 units, not hot);
       - survivors 15: gain 300–900, rep owner +3, out `despawn`;
       - empty 20;
       - booby 10: out `damage {amount 0.25, ion false}`.
     - report: enabled when security ≥ 1; rep owner +1, out `despawn`.
   - **Boarded** (the player boards a disabled ent; `lawful` = the victim's faction is major and its role ∈ {trader, civ, police, navy, hunter})
     - start:
       - `entFlag 'mrole:survivor'` → `rescue_crew`†;
       - `entFlag 'mrole:wreck'` → `wreck_log`†;
       - an empty hold → `empty`†;
       - else `aboard`.
     - take_all: enabled when `free ≥ 'entCargo'` (hint `no_space`). Dialogue adds every lot with `addCargo(world, id, qty, 0, lawful ? 1 : 0)`; out `take 'all'`. When lawful: out `crime {crime:'piracy', value:'entCargoValue'}`, `{stat:'piracy'}`, rep clan +2, rep npc −5.
     - take_some: enabled when free ≥ 1. Highest base first until the hold is full; out `take {[id]: qty}`; the same crime rule.
     - leave: no effect.
     - Pirate victims: no crime, `hot 0`.
   - **Hunter**
     - payoff: `{pay:'payoff'}`, out `leave`; the bounty stays.
     - bluff, fight and flee work as for pirates.
   - **Navy**
     - comply: out `warn {seconds 90, radius 6 000}` + `action 'leave'`.
     - papers: enabled when rep ≥ 0; roll clamp(0.5 + rep/200, 0.5, 0.95).
     - refuse: out `attack`, rep npc −5.
     - `hostile`: when the player holds a marque against the navy faction, or rep ≤ −20.
     - `ally`: a marque from that faction, or rep ≥ 30 → out `stance 'friendly'`.
   - **Smuggler**
     - buy: illegal goods at round(base × range(0.9, 1.2)), not hot; out `take`.
     - carry: `{grant:'package'}` (smuggling_run from the nearest dockable).
     - report: enabled when security ≥ 1; rep owner +2, out `flee`.
   - **Port** (no `out`, validated)
     - rumour: drink = 5 + 3 × tech, 3 per dock per day (`flags['rumour.' + dockId] = 'day:count'`).
     - forge: `ST.law.forge` for `forgeKey` (the highest bounty, else the highest fine).
     - pay_fine: `ST.law.payFine`. bribe: `ST.law.bribe`.
3. Every node with `tempered: true` must have all 6 temper keys; every other node has one key.
4. Witness-gated crime types (`assault, piracy, murder, attack_police`) may appear only in `out.crime`; `lawCrime` accepts only "no" types (validated).

**Uses:** none (data only).

---

### ST.dialogueVars (dialogue-vars.js)

**Purpose.** Var builders (D.4.5), condition values, the strength formula and the effect appliers that change the world and fill the pending Outcome. Only `dialogue.js` calls it.

**Public API**

```js
ST.dialogueVars = {
  build(world, sim, hail, tree, convoId) → vars,          // JSON; rng stream(seed, 'dlgv', convoId)
  apply(world, sim, convo, effect, rng) → void,           // mutates world and convo.outcome / convo.vars
  strengthOf(ent) → number,                               // S(maxHp, maxShield, Σ dps of ent.mounts)
  trapChance(world, security) → 0.1..0.6
};
```

**D.4.5 Formulas.**
- `ratio` = strengthOf(player) / Σ strengthOf(hail.data.group ents). It is ∞ → 9 when the group is empty.
- `toll` = round10(clamp(0.15 × credits, 150, 6 000) × {greedy 1.4, generous 0.7, other 1}).
- Cargo mode applies when value(cargo) ≥ 300. `demandCargo` then takes the highest-base lots until it reaches share × value, with share {greedy 0.75, hothead 0.6, shrewd 0.5, jovial 0.4, naive 0.35, generous 0.3}.
- `pBluff` = clamp(0.15 + 0.3 × (ratio − 1) + B[temper], 0.05, 0.85), B = {naive +0.2, generous +0.05, jovial +0.05, greedy 0, hothead −0.1, shrewd −0.15}.
- `pHelp` = clamp(0.15 × security + (a police ent within 8 000 ? 0.3 : 0), 0, 0.9).
- Reinforce: count = 1 + floor(security/2), delay = max(6, 25 − 3 × security).
- `bribeCost` = round10(max(250, 0.4 × (contraband value + fine))).
- `pBribe` = `ST.law.bribeChance(jur.government, state, security)`.
- `settleCost` = fine + bounty.
- `scanFine` = `scan.fine`; `scanValue` = `scan.value`.
- Trader reaction:
  - pComply = clamp(0.2 + 0.25 × (ratio − 1) + C[temper], 0.05, 0.95), C = {naive +0.25, generous +0.15, jovial +0.05, shrewd −0.05, greedy −0.15, hothead −0.3}.
  - Otherwise the trader fights when ratio < 0.6 or (hothead and ratio < 1.0), and flees in every other case.
- `offer` = the commodity with the most units in the trader's cargo, at price round(base × range(0.72, 0.86)), with max = min(stock, cargoFree, floor(credits / price)).
- `help`: chance 0.2, kind `fuel` (player fuel ≥ 2) or `medicine` (player holds some); helpReward = round10(range(300, 900)).
- `trap` = `hail.data.trap` when boolean, else chance(trapChance(world, security)).
- `trapChance` = clamp(0.45 − 0.07 × security + (the galaxy has a clan ? 0.1 : 0), 0.1, 0.6). This is the only trap formula in the game.
- `payoff` = round10(0.6 × the highest bounty). A hunter only hails at bounty ≥ 2 000; below 500 the result is `mistaken`.
- `entCargo` = Σ qty of the hail ent's cargo; `entCargoValue` = value(ent.cargo); `free` = `ST.ships.cargoFree(world.player)`.
- `lawful`, `security`, `owner`, `clan`, `forgeKey`, `forgeCost`, `drink`, `rumour`, `fine`, `bounty` and `state` come from `ST.law` and `ST.events`.

**Rules**
1. Every var is built once at open (port: at portTalk). Values are numbers, booleans, strings or arrays of `{commodity, qty}`.
2. `apply` is the only code that changes world state during a conversation.
   - Credits go through `ST.player.addCredits`. Negative amounts happen only after an `enable: {credits}` check. The exception is `settle` with `debt:true`, which passes `allowDebt`.
   - Cargo goes through `addCargo`/`removeCargo`, law through `ST.law.*`, rep through `addRep`, deeds through `ST.law.deed`.
3. **Outcome merge:** scalar fields are last-write-wins, `jettison`/`npcJettison`/`spawn` concatenate, and `take` maps add per commodity (`'all'` wins).

**Uses:**
- WP-A: `ST.rng.stream`, `ST.util.text`, `ST.util.clamp`, `ST.goods.get`, `ST.goods.nameKey`, `ST.goods.LIST`, `ST.equipment.get`, `ST.hulls.get`.
- WP-B: `ST.factions.get`, `ST.galaxy.dock`.
- WP-C: `ST.ships.stats`, `ST.ships.cargoFree`, `ST.player.addCredits`, `ST.player.addCargo`, `ST.player.removeCargo`, `ST.player.cargoQty`, `ST.player.addRep`, `ST.player.rep`, `ST.player.log`, `ST.events.pushNews`, `ST.events.rumour`, `ST.world.diplo`.
- WP-D: `ST.law.status`, `ST.law.record`, `ST.law.crime`, `ST.law.settle`, `ST.law.scan`, `ST.law.contraband`, `ST.law.jurisdiction`, `ST.law.bribeChance`, `ST.law.bribe`, `ST.law.forge`, `ST.law.forgeQuote`, `ST.law.payFine`, `ST.law.hasMarque`, `ST.law.deed`, `ST.missions.grant`, `ST.missionsGen.group`.
- WP-E: `ST.sim.player`, `ST.sim.ent`.

---

### ST.dialogue (dialogue.js)

**Purpose.** The conversation engine. It opens a tree for a hail or a port talk, evaluates conditions, rolls deterministically, applies effects through `ST.dialogueVars`, and hands back one Outcome when the conversation ends.

**Public API**

```js
ST.dialogue = {
  ACTIONS,                                      // ['none','leave','attack','flee','hold','despawn']
  OUTCOME_KEYS,                                 // the field names of Outcome (D.4.4)
  open(world, sim, hail) → Convo,
  choose(world, sim, convo, choiceId) → Convo,  // sim null for port convos; throws on unknown choiceId
  close(world, sim, convo) → Outcome|null,      // final Outcome (applies tree.abort first when not done); null for port
  portTalk(world, dock, role, topic) → Convo,   // role 'bartender'|'official'; topic = start node id
  strength(sim, entId) → number,                // = ST.dialogueVars.strengthOf(ST.sim.ent(sim, entId))
  trapChance(world, security) → number,         // = ST.dialogueVars.trapChance
  validate() → string[],
  textKeys() → string[]
};
// Convo = { id, npc: NpcRef|null, art: string|null, node, text: TextRef, mood: 0..3,
//   choices: [{ id, text: TextRef, enabled: bool, hint: TextRef|null }], done: bool,
//   tree, step: int, vars: {…JSON}, from: entId|0, dock: dockId|null, scene: string|null,
//   log: TextRef[], outcome: Outcome|null }     // all JSON
```

**Rules**

1. **Open.**
   - Tree selection:
     - `hail.kind === 'player'`: `hail.data.reason === 'board'` → `'derelict'` when `ent.flags.derelict`, else `'boarded'`. Otherwise `HAIL_TREE.player[ent.role] || '*'`.
     - Otherwise `HAIL_TREE[hail.kind]`.
   - npc = `ent.npc || ST.npc.forEnt(seed, g, s, ent)`, or null for derelicts. art = `'char-' + npc.char`, or null.
   - id = `'h' + sim.tick + '-' + hail.from`.
   - `outcome` starts as `{ action: 'none', group: true }`.
   - Then `start` is evaluated, followed by `enter` effects and `auto` jumps (at most 8 per step).
2. **RNG.**
   - Hail rolls: `ST.rng.stream(seed, 'dlg', convo.id, convo.step, choiceId)`.
   - Port rolls: `stream(seed, 'port', dockId, floor(day), role, topic, step, choiceId)`.
   - The same choices give a deep-equal Convo and Outcome.
3. **Choices.**
   - A choice is visible iff `if` holds. `enabled` = `enable` holds; otherwise `hint` = `startrader.dlg.hint.<name>`.
   - A disabled choice, or any choice on a done convo, returns the convo unchanged.
   - Effects apply in order. `roll` uses `rng.chance(p)`; `pick` uses `rng.weighted` over the entries whose `if` holds.
4. **Termination.**
   - A terminal node or `to: null` sets `done = true` and freezes `convo.outcome`.
   - `close` returns it. When the convo is not done, `close` first applies `tree.abort` and then returns the outcome. Calling `close` twice returns the same object and applies nothing twice.
   - Dialogue never calls `ST.simHails.apply`. WP-F endComm calls `ST.simHails.apply(sim, world, ST.dialogue.close(world, sim, convo))` exactly once per hail (request F1).
   - Every tree reaches `done` within 12 steps under any choice sequence (fuzz test).
5. **Text.**
   - key = `startrader.dlg.<tree>.<node>`, plus `'.' + npc.temper` on tempered nodes. Port trees use `startrader.port.<role>.<node>`. `textVar` replaces the key with that var's TextRef.
   - params always contain `name`, `ship`, `faction`, `credits`, plus the node's `params`.
   - Commodity params are nested `{ key: ST.goods.nameKey(id) }`; lists are arrays of `startrader.dlg.fmt.qty {qty, commodity}` (request F2).
6. **Mood** = `node.mood`, which is the portrait frame index (0 neutral, 1 talk, 2 pleased, 3 annoyed).
7. **Logging.** Every terminal node with a world effect writes one `ST.player.log` entry, `startrader.dlg.log.<tree>.<node>`, with the same params. `convo.log` collects the HUD lines.
8. **validate()** reports:
   - unknown node targets, unreachable nodes, missing temper variants;
   - `pay` choices without a credits `enable`;
   - `lawCrime` with a witness type;
   - `out` in port trees, and `out` keys not in OUTCOME_KEYS;
   - unknown var names;
   - trees without `abort` (port excepted).

**D.4.4 Outcome** (binding for WP-E; exactly one per hail; it carries no credits and no scan fields, because dialogue already applied those):

| field | type | required sim behaviour |
| --- | --- | --- |
| `action` | `'none'\|'leave'\|'attack'\|'flee'\|'hold'\|'despawn'` | for `hail.from` (and the group when `group`): leave = stance neutral, travel to dest or jump out; attack = hostile, attack the player after `delay`; flee = flee, then jump out; hold = hold position `hold` s (scan beam), then resume; despawn = remove quietly; none = resume previous AI |
| `group` | bool (default true) | action and stance also apply to every ent in `hail.data.group` |
| `delay` | 0..5 s | delay before `attack` |
| `hold` | 0..10 s | duration of `hold` |
| `stance` | `'hostile'\|'neutral'\|'friendly'\|null` | sets the stance (after action) |
| `jettison` | `[{commodity, qty, hot}]\|null` | pods from the player, 60 units behind; the cargo was already removed by dialogue; collector = `hail.from` (AI `loot`, then `leave`) |
| `npcJettison` | `[{commodity, qty, hot}]\|null` | pods from `hail.from`; the sim reduces `ent.cargo`; no collector AI |
| `take` | `'all'\|{[id]: qty}\|null` | remove from `hail.from`'s cargo without pods (trade, boarding); the player's hold was already filled |
| `spawn` | `ShipSpec[]\|null` | spawn the specs |
| `reinforce` | `{ faction, role: 'police'\|'navy', count, delay }\|null` | redirect existing ents of that role and faction within 8 000 to attack the player; spawn the rest 3 000 away after `delay` s |
| `warn` | `{ seconds, radius }\|null` | if the player is within `radius` of `hail.from` after `seconds`, apply `attack` to the group |
| `crime` | `{ crime: witnessType, value }\|null` | against `hail.from`: apply the E1 witness rule and emit SimEvent `crime` (law charges it through `onSimEvent`) |
| `damage` | `{ amount, ion }\|null` | instant damage to the player, a fraction of maxHp, shields first |
| `quiet` | 0..600 s (default 300 with `leave`) | no new hail from `hail.from` or its group |
| `text` | `TextRef\|null` | HUD message |

`apply` always clears `sim.hail` last.

**Uses:**
- WP-A: `ST.rng.stream`, `ST.util.text`, `ST.util.deepCopy`.
- WP-B: `ST.galaxy.dock`.
- WP-C: `ST.npc.forEnt`, `ST.player.log`.
- WP-D: `ST.dialogueData`, `ST.dialogueVars.*`.
- WP-E: `ST.sim.ent`, `ST.sim.player`.

---

### Texts

All English sources go into `assets/startrader/i18n/en/d.json`, written by WP-D in the order they are introduced. WP-M translates them into the 16 locales. Placeholders use `{name}` and are identical across locales.

| scheme | example | count |
| --- | --- | --- |
| `startrader.dlg.<tree>.<node>[.<temper>]` | `startrader.dlg.pirate_demand.demand.greedy` = "Nice hold, {ship}. Dump {cargo} or we open you like a tin." | 23 tempered × 6 + 76 plain ≈ 215 |
| `startrader.dlg.<tree>.<node>.c.<choice>` / shared `startrader.dlg.c.<id>` (fight, flee, bye, back, ok, comply, bluff, pay, leave) | `startrader.dlg.boarded.aboard.c.take_all` = "Strip the hold. All of it." | ≈ 125 |
| `startrader.dlg.hint.<name>` | `no_credits, no_cargo, no_police, needs_scanner, slots_full, no_fuel, no_medicine, no_space, once, no_rumours, not_shady, too_wanted` | 12 |
| `startrader.dlg.log.<tree>.<node>`, `startrader.dlg.news.<id>`, `startrader.dlg.msg.<id>`, `startrader.dlg.fmt.qty` | `startrader.dlg.log.boarded.taken_all` = "Boarded the {ship} and took {cargo}." | ≈ 80 |
| `startrader.port.<role>.<node>[.<temper>]` and choices | `startrader.port.bartender.greet.jovial` | ≈ 40 |
| `startrader.mission.<type>.{title,brief,objective.active,objective.ready,done,fail}`, `.vip`, `.trap`, `startrader.mission.chain.<id>.<step>.{title,brief,objective}`, `startrader.mission.{log,msg,news,lock,ui,risk}.*` | `startrader.mission.ui.collateral` = "Collateral {amount} (charged if the cargo is lost)" | ≈ 155 |
| `startrader.law.{status,status_desc}.<state>`, `startrader.law.crime.<type>`, `startrader.law.{deny,warn,log,news,result}.*` | `startrader.law.deny.wanted` = "Docking denied: {faction} has a bounty of {bounty} on you." | ≈ 72 |

The total is about 700 keys. WP-D writes all of them. Every key from `textKeys()`, plus the mission and law keys, must exist in `en/d.json`. The market refusal key `startrader.economy.deny.mission_cargo` belongs to WP-C.

### Tests

`scripts/test-startrader-law.mjs`:
- `PASS law-crime-table`: every crime in D.1.1 gives the listed fine, bounty and rep for sz 1–4.
- `PASS law-witness-gate`: an unwitnessed `murder` with no surviving victim is not counted; "no" crimes always count.
- `PASS law-status-shape`: status returns `{state, fine, bounty, crimes}`; clan, null and unknown keys return clean zeros.
- `PASS law-status-thresholds`: bounty 0 + fine / 1 / 14 999 / 15 000 → offender / wanted / wanted / fugitive.
- `PASS law-decay`: a 10-day grace, then 2 % per day (minimum 25); escalation at 45 days; the entry is deleted after 30 clean days.
- `PASS law-jurisdiction`: owner full charge, victim faction half, police victims full, clan victims none.
- `PASS law-marque`: buy conditions, price, exemption, prize claim, deed call, revocation, ceasefire void, expiry.
- `PASS law-bribe`: the chance table per government; window determinism; one attempt per window; failure records bribery.
- `PASS law-forge`: cost, availability, the zeroed record, 15 % detection that restores 1.5 × + 2 000.
- `PASS law-candock-matrix`: every rule-10 branch.
- `PASS law-contraband`: per government, the corporate ethos case, theocracy extras, two embargo goods per enemy.
- `PASS law-scan-montecarlo`: 4 000 seeded scans hit pH, 0.95, 0.5 and 0.15 within ±0.03.
- `PASS law-scan-hidden-alloc`: the drifter's 6 hidden units hold the highest-base contraband first.
- `PASS law-claims`: kill → claim (owner or 'any'); claimBounties refused when wanted.
- `PASS law-settle-debt`: without allowDebt it fails when short; with it the shortfall becomes debt (C stub); confiscation includes marked units.
- `PASS law-json`: the world stays JSON round-trip equal after every operation.

`scripts/test-startrader-missions.mjs`:
- `PASS missions-board-stable`: same window and strength → deep-equal; next window differs; accepted offers stay removed.
- `PASS missions-board-evict-taken`: accept, visit 9 other docks in the same window, regenerate → the accepted id is absent (also after completion); taken is pruned in the next window.
- `PASS missions-board-count`: 2..9 offers for a sparrow when a cantina or admin exists, 0 without either.
- `PASS missions-templates-200-docks`: valid Missions (ids, `to ≠ from`, deadline > day, reward 100..250 000).
- `PASS missions-threat-scaling`: 200 docks × {sparrow, stiletto, marauder}: every hostile foe group has a ratio of 0.5..2; raid and blockade ≤ 1.667; a bounty reward grows with the leader size.
- `PASS missions-deadline-feasible`: deadline − day ≥ travelDays.
- `PASS missions-cap-6`: the cap; chain steps are exempt.
- `PASS missions-courier-supply-smuggle`: completion on `docked`; cargo removal; marked units are unsellable (C stub); collateral = 1.5 × the best known price.
- `PASS missions-collateral-debt`: a broke player loses the smuggling cargo → collateral moves into debt.
- `PASS missions-escort`: done on `jumpout`; failed on `explode`; the ambush appears at 45 % with data.foes.
- `PASS missions-bounty-turnin`: kill → ready → done; failure when the target dies to someone else.
- `PASS missions-recon-watch`: waypoints become seen, then ready.
- `PASS missions-privateer`: marque granted; kills counted; marque removed on failure.
- `PASS missions-deeds`: privateer payout, envoy courier, marque kill and distress rescue each call `ST.diplomacy.deed` once (recording stub); repeated deeds in one epoch respect B's cap (stub with cap).
- `PASS missions-chain`: all three chains advance through three steps and pay the bonus.
- `PASS missions-tick-expiry`: rep fail and logs.
- `PASS missions-spawnfor-specs`: valid hull, role, `at.kind`, `flags.mission`; hostile hulls equal data.foes.
- `PASS missions-reserved`.
- `PASS missions-sanitize`: junk, oversized and hostile input is capped or dropped and never throws; valid state round-trips unchanged.

Dialogue checks, in the same file (recording `ST.simHails` stub and minimal `ST.sim` stubs):
- `PASS dialogue-validate-empty`.
- `PASS dialogue-fuzz-terminates`: 500 random runs per tree finish within 12 steps.
- `PASS dialogue-single-outcome`: every fuzz run yields one Outcome whose keys ⊆ OUTCOME_KEYS; dialogue makes 0 `simHails.apply` calls; `close` is idempotent.
- `PASS dialogue-no-double-money`: pirate pay changes credits once by toll; police comply confiscates once; the Outcome has no credits or scan fields.
- `PASS dialogue-port-no-sim`.
- `PASS dialogue-deterministic`.
- `PASS dialogue-pirate-pay-surrender`.
- `PASS dialogue-bluff-bounds`: pBluff stays within 0.05..0.85.
- `PASS dialogue-police-hidden-compartment`.
- `PASS dialogue-police-paynow-gate`: pay_now is disabled when credits < fine; pay_later is always available.
- `PASS dialogue-bribe-fail-crime`.
- `PASS dialogue-robbery-piracy-outcome`: the trader comply gives npcJettison + crime piracy.
- `PASS dialogue-boarded`: a lawful victim's take_all gives take 'all' + crime piracy + hot cargo; a pirate victim gives no crime; survivor/wreck start nodes.
- `PASS dialogue-abort`: close on an open pirate convo gives attack; on police request it gives scan_refusal + attack delay 3.
- `PASS dialogue-distress-trap-rate`: ±0.03 over 2 000 seeds; `hail.data.trap` overrides the roll.
- `PASS dialogue-keys-in-en`: every `textKeys()` key exists in `en/d.json`; tempered nodes have all 6 variants.

### Risks

- The Outcome adds `group`, `delay`, `hold`, `crime`, `damage` and `quiet`, and drops `credits` and `scan` (E4). If WP-E keeps its old shape, hail effects are lost or doubled. `dialogue-single-outcome` and `dialogue-no-double-money` guard D's side only.
- Threat scaling assumes NPC loadouts close to the reference fit (pulse lasers and gun turrets). If WP-E fits NPCs much stronger, real fights exceed the 2× cap (request E5).
- Boards now depend on the player's strength at generation. A ship change inside a window keeps the old board until the window ends or the board is evicted. This is intended, but QA may report it as stale.
- Mission-marked cargo needs C's market, removeCargo and save code to respect `cargo[c].mission`. If any path ignores it, the money pump returns. `missions-courier-supply-smuggle` covers it only through a stub.
- Deferred witness gating needs pending crimes on victim ents (E1). If simplified, piracy from boarding is over- or under-counted.
- About 700 keys × 16 locales is a large translation load. Tempering is limited to 23 nodes.

### API additions

- `ST.law.CRIMES`, `ST.law.STATUSES`: constant tables for the UI and tests.
- `ST.law.status` return shape `LegalStatus {state, fine, bounty, crimes}`: one object shape for every consumer.
- `ST.law.record(world, key)`: the raw record copy including `last`.
- `ST.law.onSimEvent(world, ev)`: one entry for sim `crime` and `kill` events.
- `ST.law.jurisdiction(world)`: owner, government and security of the current system.
- `ST.law.settle(world, key, opts{mult, confiscate, allowDebt})`: surrender and pay-now in space.
- `ST.law.bribeChance(gov, state, security)`: one pure formula for port and police bribes.
- `ST.law.forgeQuote`, `ST.law.marqueQuote`: prices before buying.
- `ST.law.scanChance(world, key, security)`: WP-E's police scan hail decision.
- `ST.law.npcBounty(rng, role, hullId)`: one bounty formula for traffic and missions.
- `ST.law.deed(world, kind, forKey, vsKey)`: the single adapter to `ST.diplomacy.deed`.
- Extra parameters on `ST.law.bribe(.., opts)`, `ST.law.forge(.., factionKey)` and `ST.law.scan(.., opts)`: target faction and security made explicit.
- `ST.missions.MAX_ACTIVE`, `watch`, `reserved`, `grant`: the cap, proximity triggers, reserved cargo and dialogue grants.
- `ST.missions.sanitize(missions, world)`: save import (C8).
- `ST.missionsGen = { board, nextStep, playerStrength, npcStrength, group, travelDays }`: split of missions.js (file missions-gen.js).
- `ST.missionsSpawn = { spawnFor, watch }`: split of missions.js (file missions-spawn.js).
- `ST.missionsData = { TYPES, TEMPLATES, CHAINS, POOLS }`, `ST.dialogueData = { TREES, PORT, HAIL_TREE }`: data namespaces (PORT in dialogue-data-port.js).
- `ST.dialogueVars = { build, apply, strengthOf, trapChance }`: split of dialogue.js (file dialogue-vars.js).
- `ST.dialogue.ACTIONS`, `OUTCOME_KEYS`, `close`, `strength`, `trapChance`, `validate`, `textKeys`: single-outcome protocol, shared formulas and test hooks.
- `Outcome` shape (D.4.4): replaces the per-kind outcome list.
- Convo extra fields `tree, step, vars, from, dock, scene, log, outcome`; `Convo.npc` may be null (derelicts).
- Hail kinds `'derelict'`, `'smuggler'` and `Hail.data.reason: 'board'|undefined`, `Hail.data.trap?: bool`, `Hail.data.group: entId[]`.
- State: `Player.claims`, `legal[key].last`, `player.cargo[c].mission: {[missionId]: qty}`, `world.missions.taken`.

### Requests to other work packages

- **A1:** temper ids `generous, greedy, shrewd, naive, hothead, jovial` in `ST.species.TEMPERS`; role `giver` in `ROLES`; `Hull.size` 1..4.
- **A2:** `scripts/startrader-test-kit.mjs` CORE list: missions-data, missions-gen, missions, missions-spawn, dialogue-data, dialogue-data-port, dialogue-vars, dialogue, in that order after law.js.
- **B1:** `Dockable.pop` is an integer 0..10; `Dockable.clan` is a clan key or null.
- **B2:** `Faction.ethos.{law, war, open}` are on a 0..1 scale.
- **B3:** `ST.galaxy.systemsNear` returns `System[]`; `ST.diplomacy.ownerKey` returns null for unclaimed systems.
- **B4:** confirm `ST.diplomacy.deed(seed, state, kind, forKey, vsKey|null)` with kinds `marque_kill, privateer_done, envoy_done, rescue` and the per-epoch cap. If B's signature differs, only `ST.law.deed` adapts.
- **C1:** `Player.claims: { [key|'any']: int }`, `legal[key].last`, and `World.missions.taken: { [offerId]: day }`, initialised in `create` and migrated in `ST.save`.
- **C2:** `ST.player.addCargo(world, id, qty, cost, hot, opts{mission})` marks units in `cargo[c].mission[id]`.
  - `removeCargo(world, id, qty, opts{mission})` removes the units marked for that mission. Without opts it removes unmarked units first, then marked ones.
  - `ST.economy.quote/trade` sell only unmarked units and refuse with reason `mission_cargo`.
- **C3:** `ST.ships.stats(ship)` returns the maximum `hp` and `shield`, `hidden` (hull.hidden + 6 per `hidden_compartment`) and `scannerTier` 0..3. `ST.ships.cargoUsed(player)` adds `ST.missions.reserved(world)`.
- **C4:** `ST.player.addCredits(world, n, reason, opts{allowDebt})` → `{ ok, debt }`. Without allowDebt it refuses when credits + n < 0. With it, the shortfall moves into `player.debt`.
- **C5:** `ST.world.land`, `launch`, `jump`, `gateJump` and `enter` call `ST.missions.onEvent` with `docked`, `launched` or `arrived`.
- **C6:** `ST.world.advance` calls `ST.law.decay(world, days)`, then `ST.missions.tick(world)`.
- **C7:** `ST.economy.legality` uses `ST.law.contraband`. Selling hot units on a lawful market reports with p = 0.25 + 0.05 × security and calls `ST.law.crime(world, owner, 'hot_goods', { value })`. Rule 8 reads `ST.law.status(..).state`.
- **C8:** `ST.save.import` passes the parsed missions through `ST.missions.sanitize(missions, world)`. `ST.economy.bestKnown(world, id, side)` returns `{ dockId, price, day } | null`. `ST.events.rumour(world, dock)` returns `{ text, truth }`. `ST.npc.make(rng, role, opts)` accepts `opts.faction`.
- **E1:** the sim emits `{ type: 'crime', crime, victimId, victimFaction, victimRole, victimHull, value, witnessed, victimSurvived }` under the D.1 witness rule. Pending crimes are emitted when the victim docks or jumps out, and dropped when it dies.
- **E2:** the sim emits `kill { killer, victimId, victimRole, victimFaction, victimHull, bounty, flags }` and `board { id, flags }`. `explode`, `dock` and `jumpout` carry `id` and `flags`. Hails carry `data.group`.
- **E3:** `ST.sim.spawn` accepts the ShipSpec shape; `ST.sim.create` calls `ST.missions.spawnFor` exactly once.
- **E4:** `ST.simHails.apply(sim, world, outcome)` implements the D.4.4 Outcome. It has no `credits` or `scan` fields, applies `crime` through E1, clears `sim.hail` last, and is called once per hail.
  - `ST.sim.board` opens `kind 'player'` with `data.reason 'board'`.
  - Police hail by `ST.law.scanChance`; fugitives (`status(..).state`) are attacked on sight.
- **E5:** traffic rules:
  - derelict: on system entry, once per visit, p 0.05 from the sim rng. A disabled hulk (mule 3 / packhorse 2 / caravel 1), role `civ`, faction null, npc null, `flags.derelict`. It hails `derelict` when the player first comes within 1 500.
  - smuggler: each trader spawned at security ≤ 2 gets `flags.smuggler` with p 0.2 and hails `smuggler` once within 2 500.
  - The sim rolls no distress trap: it may pass `hail.data.trap` computed with `ST.dialogue.trapChance`.
  - NPC loadouts stay within ±30 % of `ST.missionsGen.npcStrength`.
- **F1:** the flow loop:
  - passes every drained sim event to `ST.law.onSimEvent`, then to `ST.missions.onEvent`;
  - calls `ST.missions.watch` every 60 ticks and spawns the returned specs;
  - endComm calls `ST.simHails.apply(sim, world, ST.dialogue.close(world, sim, convo))` exactly once and never calls apply for port convos;
  - reads `ST.law.status(..).state`.
- **F2:** `kit.fill` resolves nested TextRef params and arrays (joined with ", ").
- **G1:** the comm overlay renders the Convo (art or scene when npc is null, mood frame). The cantina uses `board`, `describe` (shows risk, foes, collateral), `accept` and `portTalk('bartender', …)`. The admin screen uses `status(..).state/fine/bounty`, `record`, `payFine`, `portTalk('official', …)`, `marqueQuote`, `buyMarque` and `claimBounties`.
- **J1:** the HUD wanted badge reads `ST.law.status(world, jur.factionKey).state`.
- **M1:** loader list, `ui/desktop_startrader_test.go` and the guard and budget lists register all nine WP-D files in the order of the first table. Translate `en/d.json` into the 16 locales, keeping placeholders and the 6 temper variants.

### Review notes

1. [blocker] status shape: `status()` returns `LegalStatus {state, fine, bounty, crimes}` (clans clean zeros) and `record()` stays the raw copy. Every internal rule uses `.state`. C7, E4, F1, G1 and J1 ask the consumers to read `.state`, not `.level`.
2. [important] status string and sanitize: resolved as in 1. `ST.missions.sanitize(missions, world)` is added with explicit caps (missions rule 12) and C8 asks save import to call it.
3. [important] file size: missions is split into missions-gen.js, missions.js and missions-spawn.js, and dialogue into dialogue.js and dialogue-vars.js. dialogue-data-port.js is now pre-registered rather than conditional. The line-budget table is given, with A2 and M1 for the kit, loader and guard lists.
4. [blocker] hail protocol: there is one contract. Dialogue applies credits, cargo, law and rep itself and builds exactly one Outcome (D.4.4, no credits or scan fields). `ST.dialogue.close` returns it, and only F's endComm calls `ST.simHails.apply`, once (E4, F1). The old multi-call list is gone. Witness crimes go through `Outcome.crime`.
5. [important] money pump and debt:
   - Given units are marked in `cargo[c].mission` and markets refuse them (C2).
   - collateral = 1.5 × qty × max(base, best known sell price).
   - `addCredits` gets `allowDebt` with defined semantics (C4), used for collateral, paid fines and wanted surrender.
   - Police pay_now is enabled only when credits ≥ fine, and every `pay` effect must carry a credits `enable` (validated).
6. [important] evicted boards: `world.missions.taken` (pruned per window, cap 200) is filtered on every regeneration. Test `missions-board-evict-taken` added.
7. [important] boarding, derelicts and smugglers:
   - New `boarded` tree selected by `reason 'board'`, with take_all/take_some/leave, `take` plus `crime piracy` for lawful victims, and rep effects.
   - E5 adds the derelict (0.05, once per visit) and smuggler (flags.smuggler at security ≤ 2) traffic rules.
   - The trap formula exists only in D (`trapChance`, optional `hail.data.trap`).
8. [important] threat scaling: the hulls are drawn first with `group()` against the player's strength, and the reward is computed from them. Risk includes the strength ratio. Raid and blockade are skipped unless P ≥ 0.6 × the group. Test `missions-threat-scaling` covers 200 docks × 3 hulls with a ratio of 0.5..2.
9. [minor] deeds: `ST.law.deed` is called from the marque kill (law 15), the privateer payout, envoy couriers between majors and the distress rescue. Test `missions-deeds` covers the epoch cap through a stub, and B4 asks B to confirm the signature.

## Part E — Flight simulation (WP-E)

WP-E owns seven *core* (DOM-free) files: `sim.js`, `sim-flight.js`, `sim-weapons.js`, `sim-weapons-hit.js`, `sim-ai.js`, `sim-traffic.js` and `sim-hails.js`. It also owns `scripts/test-startrader-sim.mjs` and `assets/startrader/i18n/en/e.json`.

The sim is a deterministic 2D-plane world stepped at a fixed 60 Hz. It never reads art, the DOM, timers, `Date` or `Math.random`. All state is plain JSON (Part 0.1).

**Load order** (request to the coordinator, 0.4): `sim.js`, `sim-flight.js`, `sim-weapons.js`, `sim-weapons-hit.js`, `sim-ai.js`, `sim-traffic.js`, `sim-hails.js`. All seven are registered from day one.

**Line budgets:**

| file | lines |
| --- | --- |
| sim.js | ≈ 650 |
| sim-flight.js | ≈ 600 |
| sim-weapons.js | ≈ 600 |
| sim-weapons-hit.js | ≈ 550 |
| sim-ai.js | ≈ 850 |
| sim-traffic.js | ≈ 550 |
| sim-hails.js | ≈ 400 |

If `sim-ai.js` passes 950 lines, the role behaviours move to `sim-ai-roles.js` (the split is planned and reported).

**The sim only detects and emits.**
- It never calls `ST.law.crime`, `ST.law.scan`, `ST.law.addBountyClaim`, `ST.player.addRep`, `ST.player.record`, `ST.player.addCredits`, `ST.player.removeCargo` or `ST.missions.onEvent`.
- It never writes `world.player.stats`, `legal`, `rep` or `missions`.
- The only world writes WP-E makes are listed in sim rule 23.
- Flow (WP-F) is the single router: each drained event goes once to `ST.law.onSimEvent` (types `crime` and `kill`), then to `ST.missions.onEvent` (all types).

### Shared constants

**`ST.sim.C`** (frozen, sim-only values; catalogue rules are read from WP-A and WP-C, see the next table):

| name | value | meaning |
| --- | --- | --- |
| `DT` | 1/60 | seconds per tick |
| `AIM_ASSIST` | 0.10472 (6°) | fixed-gun and beam aim cone |
| `MASS_LOCK` | 1 500 | hostile radius that blocks cruise |
| `CRUISE_MULT` | 8 | speed-cap multiplier in cruise |
| `CRUISE_SPOOL` | 1.0 s | cruise ramp time |
| `WARP` | 4 | ticks per `step` call at time warp |
| `WARP_SAFE` | 5 000 | no hostile within this radius while warping |
| `JUMP_CLEAR` | 2 500 | a jump needs centre distance ≥ `b.r + 2 500` to every body except the gate |
| `JUMP_CHARGE` | 3 s | charge time at rate 1 (rate 0.5 when the charge started mass-locked) |
| `LAND_PAD` | 400 | `land = r + 400` |
| `DOCK_SPEED` | 80 | maximum speed for a manual docking request |
| `DOCK_AUTO_RANGE` | 3 000 | docking-computer request range from the body surface |
| `DOCK_TIME` | 3 s | docking sequence |
| `COMM_RANGE` | 5 000 | hail range |
| `WITNESS_RANGE` | 3 000 | lawful witness radius |
| `SCAN_TRIGGER` / `SCAN_HAIL` | 2 000 / 600 | police scan trigger / hail radius |
| `GRIP` | 3.0 /s | lateral velocity damping |
| `DRAG` | 0.35 /s | forward damping without thrust |
| `SOFT_CAP` | 4.0 /s | exponential approach to the speed cap |
| `REVERSE_MAX` | 0.35 | maximum backward speed as a share of `stats.speed` |
| `ION_LIMIT` | 0.5 | an ion load ≥ 0.5 × maxHp disables the ship |
| `ION_DISABLE_MIN` / `ION_DISABLE_MAX` | 6 s / 30 s | clamp for the disable duration |
| `MAX_SHIPS` | 40 | hard cap, including the player |
| `MAX_SHOTS` / `MAX_PODS` / `MAX_EVENTS` | 300 / 60 / 400 | caps (oldest first; for events, `hit` is dropped first) |
| `POD_LIFE` | 90 s | pod life (120 s for pods with `flags.mission`) |
| `DECIDE` | 15 ticks | AI decision period, staggered by `(tick + id) % 15 === 0` |
| `HAIL_COOL` | 20 s | default pause between hails |
| `HAIL_INCOMING` | 1.0 s | "incoming" phase before the sim pauses |
| `SPAWN_EVERY` | 4 s | traffic spawn period |
| `SPAWN_MIN` / `SPAWN_MIN_HOSTILE` | 3 000 / 4 000 | minimum traffic spawn distance from the player |
| `DESPAWN_FAR` | 18 000 | despawn distance (after 30 s out of combat) |
| `LAUNCH_GRACE` | 10 s | no hostile within 5 000 of the player after create |
| `STARTER_GRACE` | 120 s | starter protection window (traffic rule 11) |
| `BOUNTY_SOFT` | 3 kills / 0.25 | after 3 player pirate kills in a system on one game day, new pirates carry 25 % bounty |
| `PIRATE_PAUSE` | 60 s | pirate spawn pause after each player pirate kill |
| `DAY_SECONDS` | 144 | sim seconds per game day |

**Read from WP-A and WP-C** (never duplicated in `ST.sim.C`; values are those of Part A; key names are a request to A):

| read | key | Part A value | use |
| --- | --- | --- | --- |
| `ST.hulls.RULES` | `shieldDelay` | 3 s | regeneration pause after a hit |
| `ST.hulls.RULES` | `shieldRegenFrac` | 0.08 | fallback only when `stats.shieldRegen` is missing |
| `ST.hulls.RULES` | `sensorBase` | 6 000 | fallback only when `stats.scanner` is missing |
| `ST.equipment.RULES` | `ionDecay` | 8 /s | ion load decay (points per second) |
| `ST.equipment.RULES` | `ecmRange` | 400 | ECM roll distance; the chance is `stats.ecm` (item value 0.6) |
| `ST.equipment.RULES` | `mineTrigger` | 70 | mine trigger: distance to the target's hull edge |
| `ST.equipment.RULES` | `missileLifeMul` | 1.25 | missile life = `range / speed × 1.25` |
| `ST.equipment.RULES` | `afterburnerMult` / `afterburnerEnergy` | 1.6 / 22 /s | boost multiplier for accel and cap / energy drain |
| `ST.equipment.RULES` | `cloakDrain` | 30 /s | cloak energy drain |
| `ST.equipment.RULES` | blast falloff | linear to 0 | `dmg × (1 − d / blast)` |
| ShipStats (C) | `hp, shield, shieldRegen, energy, energyRegen, speed, accel, turn, cargo, fuel, mass, radius, scanner, ecm, cloak, afterburner, fuelScoop, cargoScoop, tractor, dockComputer, repairRate, escapePod` | C's formulas over A's RULES | all flight and defence values |

Point defence is a turret weapon (Part A, `point_defence` with `weapon.pd === true`). It is handled as a turret mount (weapons rule 8), not as a stat.

### ST.sim (sim.js)

Purpose: creates a `Sim` for the player's current system and orchestrates the fixed-step loop. It also owns contacts, targeting, the Ent factory with all ShipSpec placements, stance and NPC hostility. The flight work is delegated to `ST.simFlight`.

**Public API**

```js
ST.sim = {
  C,
  create(world, opts) → Sim,
  //  opts = { from: 'dock'|'jump'|'gate', dockId?: bodyId, fromS?: number,
  //           hardpoints?: { [hullId]: { length, primary: [x,y,z][], secondary: [x,y,z][], turret: [x,y,z][] } } }
  step(sim, world, input) → void,               // one 1/60 s frame of real time; runs sim.speed ticks
  drain(sim) → SimEvent[],                      // returns and clears sim.events
  player(sim) → Ent,                            // ent with id sim.playerId (always 1)
  ent(sim, id) → Ent | null,
  contacts(sim) → Contact[],
  setTarget(sim, id) → boolean,                 // 0 clears; false if not a selectable ship
  cycleTarget(sim, mode) → entId | 0,           // 'next'|'prev'|'hostile'|'nearest'|'clear'
  setNav(sim, nav) → Nav | null,                // { kind:'body', id: bodyId } | { kind:'jump', id: toS } | null
  toggleCruise(sim) → { ok, on, reason },       // null|'mass_lock'|'disabled'|'docking'|'charging'
  setAutopilot(sim, on) → { ok, reason },       // null|'no_nav'|'disabled'|'docking'
  setSpeed(sim, speed) → { ok, speed, reason }, // 1|4; null|'unsafe'
  canJump(sim, world) → { ok, reason, need },   // null|'near_body'|'docking'|'disabled'|'charging'|'ended'
  requestJump(sim, world, toS) → { ok, reason, fuel, days, cancelled },
  //  toS number = hyperspace, null = gate; a second call while charging cancels (ok:true, cancelled:true)
  //  extra reasons: 'range'|'fuel'|'no_gate'|'gate_far'|'gate_fee'
  requestDock(sim, world) → { ok, reason, dockId, auto },
  //  null|'no_dock'|'too_far'|'too_fast'|'hostiles'|'refused'|'disabled'|'charging'
  hail(sim, world) → { ok, reason },            // null|'no_target'|'too_far'|'busy'
  board(sim, world) → { ok, reason },           // null|'no_target'|'not_disabled'|'too_far'|'too_fast'|'busy'
  spawn(sim, world, spec: ShipSpec) → Ent | null,  // null at MAX_SHIPS or on an unplaceable spec
  massLocked(sim) → boolean,
  toggleCloak(sim) → { ok, on, reason },        // addition; null|'no_cloak'|'no_energy'|'disabled'
  jumpPoint(sim, toS) → { x, y },               // addition
  hostile(sim, a, b) → boolean                  // addition: NPC vs NPC hostility (rule 19)
};

// Shape additions (all JSON):
Sim += { info: SimInfo, end: null | { kind:'dock'|'jump'|'gate'|'death', dockId?, toS?, killer? },
         flags: { hailCool, lastGreet, scanned: { [factionKey]: true }, distressDone, pending: PendingCrime[],
                  fire2Prev, warnT: { [code]: t }, pirateKills, piratePauseUntil, starter: boolean } }
Sim.jump = { charge, toS, gate: boolean, rate: 1 | 0.5 } | null
Sim.traffic = { timer, counts: RoleCounts, targets: RoleCounts, queue: { spec: ShipSpec, at }[],
                backup: { [factionKey]: t } }
SimInfo = { seed, systemId, owner: factionKey|null, government, security, traffic, war, frontline,
            danger: 0..3, difficulty, ring, belt: { r0, r1 } | null, wars: [factionKey, factionKey][],
            clans: factionKey[], majors: factionKey[], docks: bodyId[], haven: boolean }
RoleCounts = { trader, police, pirate, navy, hunter, civ }
PendingCrime = { crime, victimId, victimFaction, victimRole, victimHull, value, x, y, t, flags }
Ent += { ctl: { thrust, turn, face: number|null, fire, fire2, boost } }
Ent.cargo = { [commodityId]: qty }                 // NPC hold; null for the player (world.player.cargo)
Ent.flags (all optional): { mission, mrole, hot, lastHit, ionLoad, cruiseT, docking: { dockId, t }, jumpT,
         hailed: { [kind]: true }, attackedBy: { [entId]: t }, firstHitBy: { [entId]: t }, wanted, bountyFaction,
         group, leader, distress, calm, lootUntil, mood, autoDock, strafe, strafeT, prevAi, assaultT, tier }
Mount += { aim: number, beam: number, pd: boolean }
Shot  += { item, age, armed: boolean, hp: number }  // hp: missiles 1, others 0 (PD bolts kill missiles)
Pod   += { from: entId, flags: { mission?, mrole? } }
Hail  += { t, prev: aiState | null }
Contact = { id, kind: 'ship'|'body'|'pod'|'missile'|'mine'|'nav', role, hull, faction, name, x, y, dx, dy, dist,
            bearing, r, stance, hostile, target, disabled, mission: boolean }
// ShipSpec (binding; identical to Part D's ShipSpec, extended by 'point'):
ShipSpec = { role, hull?, faction?, tier?: 0..3, fit?, livery?, name?, npc?, credits?,
             cargo?: { [commodityId]: qty }, hot?: boolean, stance?, disabled?: number (seconds, 1e9 = until rescued),
             ai?: { state, dest?: Dest, target?: entId }, bounty?, bountyFaction?, wanted?: boolean,
             flags?: { mission?, mrole?, group?, leader?, distress? }, delay?: seconds, heading?,
             at: { kind:'body'|'belt'|'jump'|'near'|'dock'|'point', id?, dist?, x?, y? } }
Dest = { kind: 'body'|'jump'|'point', id, x, y }
Input += { boost?: boolean }
```

**Rules**

1. **create.**
   - `sim.g, sim.s` = `world.loc`.
   - `sim.rng = ST.rng.seedOf(world.seed, 'sim', systemId, Math.floor(world.day * 1440))`.
   - Start values: `t 0, tick 0, speed 1, playerId 1, nextId 2, target 0, nav { kind:null, id:null, x:0, y:0 }, cruise false, autopilot false, jump null, hail null, end null, alert 0`.
   - `SimInfo` is filled once from WP-B and WP-C queries. `step` never re-derives galaxy data.
   - `info.haven` = any dock with `services.blackMarket` and a `clan`.
   - `flags.starter` = `ST.hulls.get(ship.hull).size === 1 && world.player.stats.jumps < 10`.
2. **SimBody list** (fixed array order).
   - The star comes first: `{ id: systemId+'-star', kind:'star', x:0, y:0, r: star.radius, land: 0, dock: false }`.
   - Then one entry per `Body` in index order. A body without a parent sits at `(orbit·cos angle, orbit·sin angle)`. A moon sits at its parent's position plus its own offset.
   - Fields: `r = radius`, `land = r + 400`, `dock = body.dock !== null`.
   - With `system.gate`, add `{ id: systemId+'-gate', kind:'gate', r:120, land:600, dock:false }` at polar `(min(19 800, maxOrbit + 2 000), 2π·hash32(systemId+':gate')/2³²)`.
   - Bodies never move.
3. **Jump ring.**
   - `info.ring = clamp(max over non-gate bodies of (|pos| + r) + 2 600, 4 000, 19 800)`.
   - `jumpPoint(sim, toS)` = the ring point at the bearing `atan2(T.y − S.y, T.x − S.x)` (galaxy coordinates from `ST.galaxy.system`).
   - If that point is within `JUMP_CLEAR` of the gate, the bearing turns in steps of +0.15 rad until it is clear.
4. **Player placement.**
   - `'dock'`: `dir` = unit vector of the body position (+X at the origin); `pos = body + dir·(land + 60)`; heading `angle(dir)`; `v = dir·0.4·speed`. Event `launch`.
   - `'jump'`: `pos = jumpPoint(sim, fromS)`; heading toward the star; `v = 0.5·speed`. Event `jumpin`.
   - `'gate'`: `pos = gate + unit(gate→star)·700`; heading toward the star; `v = 0.3·speed`. Event `jumpin {gate:true}`.
   - The player Ent:
     - `role 'player'`, `faction null`, `hp = world.player.ship.hp`, `shield = maxShield`, `energy = maxEnergy`, `cargo null`;
     - `livery = ship.livery || ST.ships.defaultLivery(hull)`, `stance 'friendly'`;
     - mounts from `world.player.ship.fit` and `.ammo`.
   - Then `ST.simTraffic.init(sim, world, r)` runs, exactly once.
5. **Step.**
   - `step` returns at once when `sim.end` is set or `sim.hail?.state === 'open'`.
   - Otherwise it runs `sim.speed` ticks with the same input. Each tick starts with `r = ST.rng.fromState(sim.rng)` and ends with `sim.rng = r.state()`.
   - Each tick (`t += DT`, `tick++`) runs these phases in order:
     1. `ST.simFlight.input`
     2. `ST.simFlight.autopilot`
     3. `ST.simAi.step`
     4. `ST.simFlight.move` (includes `ST.simHit.regen`, docking and jump timers)
     5. `ST.simWeapons.fire`
     6. `ST.simWeapons.shots`
     7. `ST.simHit.collide`
     8. `ST.simHit.resolveDeaths`
     9. `ST.simHit.pods`
     10. `ST.simTraffic.step`
     11. `ST.simHails.tick`
     12. bookkeeping: `ST.simHit.flushPending`; recompute alert, mass lock and warp safety; `world.player.ship.hp = round(player.hp, 1)`.
   - Phase 12 calls no WP-D function.
   - Ents are processed in array (spawn) order. Removals happen only in phases 8 and 10, with a stable filter.
6. **Stance** toward the player (recomputed on spawn, after each hail close, every 60 ticks, and when an ent is hit by the player).
   - **pirate**:
     - `rep(clan) ≥ 60` → friendly; `≥ 20` → neutral;
     - else neutral while its demand is pending (`!flags.hailed.pirate`), hostile after the demand hail closed without a `leave`/`release`/`stance` outcome or after it refused to wait (rule 1 of sim-hails);
     - `flags.calm` → neutral for the rest of the visit.
   - **police / navy**, by `ST.law.status(world, f).level`:
     - `'fugitive'` → hostile;
     - `'wanted'` → neutral until its surrender hail closes with `attack` or 120 s pass after the first sighting, then hostile;
     - `rep(f) ≥ 40` → friendly; else neutral;
     - navy is also hostile at `rep(f) ≤ −20`.
   - **hunter**: hostile.
   - **trader / civ**: friendly at `rep(f) ≥ 40`, else neutral.
   - Any ent damaged by the player becomes hostile until it despawns, unless a later `stance` outcome sets it.
   - An explicit `spec.stance` is kept until the first recompute after a hail with that ent.
7. **Ent factory** (`spawn`).
   - At `ents.length ≥ MAX_SHIPS` it returns null (traffic re-queues its own specs).
   - Tier: `tier = spec.tier ?? info.danger`; while starter protection applies (traffic rule 11) pirates and hunters get `min(tier, 1)`.
   - Hull: `hull = spec.hull || ST.simTraffic.hullFor(sim, role, tier, r)`.
   - Fit: `fit = spec.fit || ST.ships.loadout(hull, role, tier, r)`.
   - Ship state and stats: `shipState = ST.ships.create(hull, { fit })`; `stats = ST.ships.stats(shipState)` as a plain copy.
   - Pools: `hp = maxHp = stats.hp`, `shield = maxShield`, `energy = maxEnergy`.
   - Mounts: `ST.simWeapons.mounts(hull, fit, shipState, opts.hardpoints?.[hull])`.
   - Faction: `spec.faction`, or the role default:
     - police and navy: `info.owner`;
     - trader and civ: owner with 70 % (or always when there is no other major), else `r.pick(info.majors)`;
     - pirate: `r.pick(info.clans)`;
     - hunter: `null`.
   - Livery: faction livery (`ST.factions.livery(ST.factions.get(seed, f))`) for police, navy and pirate; traders 50 % faction livery, else `ST.ships.defaultLivery(hull)`; `spec.livery` wins.
   - Name and NPC: `name = spec.name || ST.names.ship(r, role)`; `npc = spec.npc || ST.npc.forEnt(seed, g, s, ent)`.
   - Cargo: `cargo = spec.cargo ? copy : ST.simTraffic.cargoFor(sim, role, hull, r)`; `flags.hot = spec.hot ?? (role === 'pirate')`.
   - Other fields: `credits`, `bounty`, `bountyFaction`, `flags.wanted = !!spec.wanted`.
   - `spec.flags` (`mission`, `mrole`, `group`, `leader`, `distress`) is copied into `ent.flags`.
   - Disabled: `disabled = spec.disabled || 0`.
   - AI state: `ai = { state: spec.ai?.state || roleDefault, target: spec.ai?.target || 0, dest: spec.ai?.dest || null, timer: 0, home: null, data: {} }`.
   - Placement, `at.kind` (with `dist` defaults):

     | kind | position | heading / v | events |
     | --- | --- | --- | --- |
     | `jump` | `jumpPoint(sim, at.id)` if `at.id` is a system index, else the ring at `r.range(0, 2π)` | toward the star, 0.5·speed | `spawn {how:'jump'}`, `jumpin` |
     | `dock` | like the player launch at dock `at.id` (fallback: random `info.docks`) | outward, 0.4·speed | `spawn {how:'dock'}`, `launch` |
     | `body` | body `at.id` + unit(random angle)·`(b.r + (at.dist ?? 800))` | tangent, 0 | `spawn {how:'appear'}` |
     | `belt` | belt mid-radius `(r0 + r1)/2` at a random angle, or `(ring − 3 000)` without a belt | tangent, 0 | `spawn {how:'appear'}` |
     | `near` | ent `at.id` (default the player) + unit(random angle)·`(at.dist ?? 2 500)` | toward that ent, 0 | `spawn {how:'appear'}` |
     | `point` | `(at.x, at.y)` | `spec.heading ?? toward the star`, 0 | `spawn {how:'appear'}` |

   - Unknown `at.kind` or a missing body id returns null and emits `msg startrader.sim.spawn_failed` (level `warn`).
   - Mission and hail spawns (`flags.mission` set, or the call comes from `ST.simHails.apply`) ignore `SPAWN_MIN`.
   - `delay` is honoured only by traffic queues. `ST.sim.spawn` itself places at once.
8. **Contacts.**
   - Radar range `R = stats.scanner || ST.hulls.RULES.sensorBase`.
   - Listed: all bodies including the gate; ships within R (cloaked ones only within 400); pods, missiles and mines within `min(R, 3 000)`; the nav point as `kind:'nav'`.
   - `dx, dy` are relative to the player, `bearing = atan2(dy, dx)`, `hostile = stance === 'hostile' || (ai.state === 'attack' && ai.target === 1)`, `mission = !!flags.mission`.
   - Sorted by `dist` ascending, ties by id; the player is excluded.
9. **Targeting.**
   - Selectable targets are ship contacts.
   - `'next'`/`'prev'` walk the contacts in distance order from the current target, with wrap-around. `'hostile'` does the same over `hostile` only. `'nearest'` picks index 0. `'clear'` sets 0.
   - A target that dies, despawns or stays outside R for 3 s is cleared.
10. **Mass lock.** `massLocked(sim)` is true when any Ent that is not disabled and not cloaked is within `MASS_LOCK` of the player and either:
    - has `stance === 'hostile'`, or
    - has `ai.target === 1` with `ai.state ∈ {attack, pursue}`.

    This includes pirates approaching to make a demand.
11. **Time warp.**
    - `setSpeed(sim, 4)` needs all of these: not mass-locked; no hostile within `WARP_SAFE`; no live missile or shot with `target === 1`; `hail` null; `jump` null; not docking; not disabled; `alert < 0.2`.
    - Phase 12 drops warp to 1 as soon as one condition fails (event `warp {speed:1, reason}`).
    - `setSpeed(sim, 1)` always succeeds.
12. **Cloak** (`toggleCloak`).
    - It needs `stats.cloak`, `energy > 10` and not disabled.
    - While cloaked: drain `ST.equipment.RULES.cloakDrain` energy/s; no firing (rule 2 of weapons).
    - It breaks at energy 0 or when the ship is hit (event `msg startrader.sim.cloak.off`).
13. **Toggles and requests.** `toggleCruise`, `setAutopilot`, `canJump`, `requestJump` and `requestDock` validate and delegate to `ST.simFlight` (rules there).
    - `hail` needs a target within `COMM_RANGE` and `sim.hail` null.
    - `board` needs a disabled target, distance ≤ `r_t + r_p + 60` and relative speed ≤ 30.
    - Both open through `ST.simHails.open` (hails rule 5).
14. **Player death.** When the player's `hp ≤ 0`:
    - event `death {id:1, killer, pod: !!stats.escapePod}`;
    - `sim.end = { kind:'death', killer }`.

    The world consequence is `ST.world.death` (C, called by flow).
15. **Alert.** `sim.alert` feeds the HUD and WP-L's Strudel situation choice (≥ 0.3 tension, ≥ 0.6 combat).
    - Target value:
      - 1 if a hostile within 3 000 attacks the player, or a missile homes on the player;
      - 0.6 if any hostile is within 5 000;
      - 0.3 if a pirate is within R;
      - else 0.
    - It rises at 1/s and falls at 0.25/s.
    - `alarm` events:
      - crossing 0.6 upward (`'hostile'`);
      - a missile lock (`'missile'`);
      - hull < 25 % (`'hull'`, once per 10 s);
      - mass lock start (`'mass_lock'`).
16. **NPC vs NPC hostility** (`hostile(sim, a, b)`), symmetric:
    - pirate ↔ trader, civ, police, navy, hunter;
    - police/navy ↔ any ent with `flags.wanted`;
    - police/navy of faction A ↔ any ship of faction B when `[A, B]` or `[B, A]` is in `info.wars`;
    - never within one faction, except against `flags.wanted`;
    - an ent with `ai.target === other.id` in state `attack` is hostile to that one.
17. **Time.** `step` never changes `world.day`. Flow advances `ticks·DT / DAY_SECONDS` days with `ST.world.advance`.
18. **Determinism.**
    - The only randomness is `sim.rng` via `fromState`; static seeds use `ST.rng.seedOf`.
    - Object keys are never iterated for decisions: cargo in `ST.goods.LIST` order, factions in `info` array order.
    - No wall clock, no `Math.random`.
    - `ST.util.deepCopy(sim)` replays identically with the same inputs.
19. **Event flags.** Every ent-scoped event (`kill, explode, board, dock, jumpout, despawn, launch, spawn, scoop`) carries `flags: { mission: ent.flags.mission ?? null, mrole: ent.flags.mrole ?? null }`. For `scoop`, these are the source pod's flags.
20. **Event names.** The sim's `dock`, `launch`, `jumpin` and `jumpout` are ent events. WP-C's world events are `docked`, `launched`, `arrived` and `death`, so there is no collision.
21. **Mission-free.** Mission logic lives in WP-D only. The sim calls `ST.missions.spawnFor` once (traffic rule 9) and never `onEvent`.
22. **Caps.** `MAX_EVENTS` per `step`; beyond it `hit` events are dropped first, then `fire`.
23. **World writes by WP-E** (exhaustive; `sim.world.writes` checks it):
    - `world.player.ship.hp` (phase 12);
    - `world.player.ship.ammo[item]` (−1 per missile or mine launched by the player);
    - `world.player.ship.fuel` (fuel scoop);
    - `world.player.cargo`, only through `ST.player.addCargo` when scooping;
    - `world.flags['stsim.pk.' + systemId]` (pirate kill counter, traffic rule 13).

**Uses:**
- WP-A: `ST.util.*`, `ST.rng.seedOf`, `ST.rng.fromState`, `ST.rng.hash32`, `ST.hulls.get`, `ST.hulls.RULES`, `ST.equipment.RULES`, `ST.names.ship`.
- WP-B: `ST.galaxy.system`, `ST.galaxy.dockables`, `ST.galaxy.dock`, `ST.galaxy.universe`, `ST.factions.list`, `ST.factions.get`, `ST.factions.livery`, `ST.diplomacy.ownerKey`, `ST.diplomacy.security`, `ST.diplomacy.traffic`, `ST.diplomacy.frontline`, `ST.diplomacy.enemiesOf`.
- WP-C: `ST.world.galaxy`, `ST.world.system`, `ST.world.diplo`, `ST.ships.create`, `ST.ships.stats`, `ST.ships.defaultLivery`, `ST.ships.loadout`, `ST.npc.forEnt`, `ST.player.rep`.
- WP-D: `ST.law.status`.

### ST.simFlight (sim-flight.js)

Purpose: input mapping, flight model, cruise, autopilot with body avoidance, jump charge and docking, for the player and NPCs.

**Public API**

```js
ST.simFlight = {
  input(sim, world, input) → void,                 // phase 1
  autopilot(sim, world) → void,                    // phase 2
  move(sim, world, r) → void,                      // phase 4 (all ents)
  steer(sim, ent, dest: Dest, stop) → void,        // writes ent.ctl toward dest (AI and autopilot)
  avoid(sim, ent, tx, ty) → { x, y },              // waypoint after body avoidance
  cruiseAllowed(sim, ent) → { ok, reason },
  canJumpAt(sim, x, y) → { ok, need },
  requestJump(sim, world, toS) → { ok, reason, fuel, days, cancelled },
  requestDock(sim, world) → { ok, reason, dockId, auto }
};
```

**Rules**

1. **Input.**
   - Input is ignored while disabled, docking or `sim.end`.
   - Mapping:
     - `ctl.thrust = clamp(thrust, −1, 1)`, `ctl.turn = clamp(turn, −1, 1)`;
     - `ctl.face = aim ? angleTo(player, aimX, aimY) : null`;
     - `ctl.fire = !!fire`, `ctl.fire2 = fire2 && !flags.fire2Prev` (rising edge);
     - `ctl.boost = !!boost && stats.afterburner && energy > 0`.
   - With the autopilot on, `|thrust| > 0.1` or `|turn| > 0.1` switches it off (`msg startrader.sim.ap.off`).
2. **Flight model.** Per ent, with `V = stats.speed`, `A = stats.accel`, `W = stats.turn` (rad/s) and `B = ST.equipment.RULES.afterburnerMult` when boosting, else 1.
   - **Turning**: `heading = turnToward(heading, face, W·DT·k)` when `face` is a number, else `wrapAngle(heading + turn·W·DT·k)`; `k = 0.5` while `cruiseT > 0.5`, else 1.
   - **Thrust**: with `f = (cos h, sin h)`, `vf = v·f`, `vl = v − f·vf`:
     - `thrust > 0`: `vf += A·B·thrust·DT`;
     - `thrust < 0`: if `vf > 0`, `vf += A·thrust·DT`; else `vf = max(vf + 0.5·A·thrust·DT, −REVERSE_MAX·V)`.
   - **Drag**: `vl *= exp(−GRIP·DT)`; when `thrust === 0`, also `vf *= exp(−DRAG·DT)`.
   - **Cap**: `cap = V·(1 + (CRUISE_MULT − 1)·cruiseT)·B`. If `|v| > cap`, then `|v| = cap + (|v| − cap)·exp(−SOFT_CAP·DT)`. Integrate `x += vx·DT`, `y += vy·DT`.
   - **Boost** drains `afterburnerEnergy` per second.
   - **Disabled ships**: `ctl` is zeroed and `cruiseT` decays to 0.
3. **Cruise.**
   - `cruiseT` approaches its target (1 = on and allowed, 0 = off) at `1/CRUISE_SPOOL` per second.
   - `cruiseAllowed` for the player fails with `'mass_lock'`, `'disabled'`, `'docking'` or `'charging'`.
   - Player cruise drops (`sim.cruise = false`, event `cruise {on:false, reason}`) on: mass lock; the player firing (`'fire'`); the player taking damage (`'hit'`); entering any body's `land` (`'gravity'`); a jump charge starting (`'charging'`); a docking sequence starting (`'docking'`).
   - NPCs cruise while in `travel` or `flee` when no ent hostile to them is within `MASS_LOCK` and the destination is > 3 000 away.
4. **Autopilot.** It needs `nav.kind`.
   - Steering: `steer(sim, player, navDest, stop)` with `stop = land − 50` for a body and 0 for a jump or the gate.
   - `steer`: `face = angleTo(avoid(...))`; desired speed `vd = min(cap, sqrt(2·A·max(0, d − stop)))`; thrust 1 if `vf < vd`, −1 if `vf > vd + 5`, else 0; thrust is capped at 0.2 while the angle error is > 0.6 rad.
   - Cruise switches on automatically when allowed and `d > 2 500 + 12·V`, and off when `d < 12·V`.
   - Arrival at a body (`d ≤ land − 50`, speed ≤ 40): autopilot off, `msg startrader.sim.ap.arrived`; with `stats.dockComputer`, `requestDock` runs.
   - Arrival at a jump: once `canJump().ok`, the autopilot switches off and `requestJump(nav.id)` runs.
   - A gate nav arrives at `d ≤ 600`.
5. **Body avoidance** (`avoid`). If the segment ent → (tx, ty) passes within `b.r + 250` of a body that is not the destination, the waypoint is `b + n·(b.r + 400)`. Here `n` is the unit normal of the segment on the ent's side (sign of the cross product). The nearest such body along the segment wins.
6. **Jump.**
   - `requestJump(toS)` checks, in order:
     1. a second call while charging cancels (`charge {state:'cancel', reason:'manual'}`, result `cancelled:true`);
     2. `ST.routes.check(galaxy, s, toS, player.stats, world.player.ship.fuel)` must pass (its reason is copied: `'range'`/`'fuel'`);
     3. `canJump` must pass;
     4. for the gate (`toS === null`): the system has a gate (`'no_gate'`), `d(player, gate) ≤ 600` and speed ≤ 120 (`'gate_far'`), and `world.player.passes.gate || credits ≥ ST.routes.gateFee(seed, g, toG)` (`'gate_fee'`).
   - On success: `sim.jump = { charge: 0, toS, gate, rate: massLocked ? 0.5 : 1 }` and event `charge {state:'start', need: 3 / rate}`. The rate is fixed at the start: a charge begun before any lock keeps 1×.
   - Each tick: `charge += DT·rate`.
   - Cancels (event `charge {state:'cancel', reason}`): entering `JUMP_CLEAR` of a body (`'near_body'`); being disabled or taking ion damage (`'ion'`); starting a docking sequence (`'docking'`). Normal hits do not cancel. Hails pause the charge, because no tick runs.
   - At `charge ≥ 3`: events `charge {state:'done'}` and `jumpout {id:1, toS, gate, flags}`, then `sim.end = { kind: gate ? 'gate' : 'jump', toS }`.
   - The sim never calls `ST.world.jump`/`gateJump`. `fuel` and `days` in the result come from `ST.routes.check` for display only.
7. **canJump / canJumpAt.**
   - `canJumpAt` is ok when the centre distance to every non-gate body is ≥ `b.r + JUMP_CLEAR`; `need` = the largest shortfall.
   - `canJump` adds the reasons `'docking'`, `'disabled'`, `'charging'` and `'ended'`.
8. **Docking** (`requestDock`).
   - The dock is the nav body if it docks, else the nearest docking SimBody (`'no_dock'` if none).
   - Refusal reasons, in order:
     - `'disabled'`; `'charging'`;
     - `'too_far'`: `d > land`, or `> b.r + DOCK_AUTO_RANGE` with a docking computer;
     - `'too_fast'`: speed > 80 (no limit with a docking computer);
     - `'hostiles'`: mass-locked;
     - `'refused'`: `ST.law.canDock(world, ST.galaxy.dock(seed, dockId)).ok === false`; its reason goes into a `msg`.
   - With a docking computer outside `land`: `auto: true`, the autopilot is set to the body and docks on arrival.
   - Otherwise `flags.docking = { dockId, t: 0 }`: input is ignored and the ship is pulled toward the edge at `2·d/DOCK_TIME` per second.
   - At 3 s: event `dock {id:1, dockId, flags}` and `sim.end = { kind:'dock', dockId }`.
9. **NPC jump and dock** (used by `ST.simAi`).
   - While `canJumpAt` holds and the state is `jumpout` or `flee`, `flags.jumpT += DT` (reset on disable). At 3 s: `jumpout {id, toS:null, flags}`, then `despawn {reason:'jump'}`.
   - Within `land − 100` at speed ≤ 80 in state `dock`: 2 s, then `dock {id, dockId, flags}` and `despawn {reason:'dock'}`.

**Uses:** `ST.util.*`, `ST.routes.check`, `ST.routes.gateFee`, `ST.galaxy.dock`, `ST.world.galaxy`, `ST.law.canDock`, `ST.equipment.RULES`; WP-E internals `ST.simHit.regen`, `ST.sim.massLocked`.

### ST.simWeapons (sim-weapons.js)

Purpose: mounts, firing, bolts, beams, missiles, mines, turrets and point defence, shot movement, and the single strength formula.

**Public API**

```js
ST.simWeapons = {
  mounts(hullId, fit, shipState, hardpoints?) → Mount[],
  fire(sim, world, r) → void,            // phase 5
  shots(sim, world, r) → void,           // phase 6
  dps(ent) → number,
  strength(ent) → number                 // the only strength formula in the game (D calls it too)
};
```

**Rules**

1. **Mounts.**
   - One Mount per non-null slot in `fit.primary`, `secondary` and `turret`: `{ slot, item, cool: 0, ammo, hp, aim: 0, beam: 0, pd: !!weapon.pd }`.
   - `ammo`: for the player, `shipState.ammo[item]` split evenly across mounts of that item; for NPCs, `weapon.ammo`, with NPC traders at ×0.5 and **pirates of tier 0 at 0** (starter fairness).
   - Hull space: `+x` forward, `+y` left.
   - With manifest hardpoints `[x, y, z]` and `s = 2·hull.radius / length`: `hp = [z·s, x·s]`.
   - Fallback (`r` = radius, `N` = slots, `i` = index):
     - primary `[0.8r, (i − (N−1)/2)·0.45r]`;
     - secondary `[0.2r, (i % 2 ? −1 : 1)·0.3r]`;
     - turret `[−0.1r·i, 0]`.
   - The manifest only moves muzzles.
2. **Weapon data** comes from `ST.equipment.get(item).weapon`.
   - Cooldown `1/rate` s.
   - A bolt costs `energy` per shot. A beam costs `energy`/s and deals `dmg`/s.
   - Missiles and mines cost ammo only.
   - Firing needs `energy ≥ cost`, `cool ≤ 0`, `ammo > 0` where it applies, and the ent not cloaked.
3. **Fixed guns and aim assist.**
   - The lead angle `L` is the intercept solution against the owner's target (the player's `sim.target`, an NPC's `ai.target`); the direct angle if there is none.
   - Shot direction = `L` if `|wrapAngle(L − heading)| ≤ AIM_ASSIST`, else `heading`.
   - NPC shots add `gauss()·σ` (sim-ai rule 13).
   - Muzzle = `pos + rot(heading)·hp`.
4. **Bolt.** `Shot { kind:'bolt', v = dir·speed + owner v, life = range/speed, r: 3, dmg, ion, target: 0, color, item, hp: 0 }`. Event `fire`.
5. **Beam.**
   - While fire is held, a ray along the assisted direction up to `range` hits the first ent (circle `stats.radius`, owner excluded).
   - It deals `dmg·DT` and `ion·DT`, and `mount.beam` = the hit distance or `range`.
   - `fire` is emitted on the rising edge; `mount.beam = 0` when off.
6. **Missile.**
   - `fire2` launches from the next secondary mount with ammo (round robin): `{ kind:'missile', speed, life = range/speed·missileLifeMul, hp: 1, target }`.
   - `target` = the owner's target if it is within `range` and ±30° of the heading, else 0 (dumb fire).
   - Homing: `heading = turnToward(heading, L, weapon.homing·DT)`, `|v| = speed`.
   - It detonates on contact or at the end of its life. With `weapon.blast > 0` it deals area damage `dmg·(1 − d/blast)` to every ent within `blast` (owner excluded).
   - An EMP missile is a missile with `ion > 0`.
   - ECM: each homing missile gets one roll when it first comes within `ecmRange` of an ent with `stats.ecm > 0`; with chance `stats.ecm` it sets `target = 0`.
   - `alarm {reason:'missile'}` when the target is the player.
   - A player launch also does `world.player.ship.ammo[item] −= 1`.
7. **Mine.**
   - `{ kind:'mine', v = owner v·0.2, damped exp(−1.0·DT), life: 60, armed after 1.5 s, r: 6 }`.
   - Armed, it triggers when an ent that is not of the owner's faction (the player counts as faction null) has `d − stats.radius ≤ mineTrigger` (70).
   - Area damage `dmg·(1 − d/blast)`, with `blast` defaulting to 120.
8. **Turrets.**
   - Normal turret: the target is the owner's target if hostile to the owner, else the nearest hostile within range (for the player: the nearest hostile contact).
   - `aim` turns toward `L − heading` at 2.5 rad/s, limited to `weapon.arc` around 0 when `arc < 2π`.
   - It fires at an aim error < 0.05 rad, with the target in range and no friendly ent within 6° and closer.
   - A `pd` mount targets only hostile missiles and armed mines within its range, nearest first. Its bolts collide with shots of kind `missile`/`mine` (swept test with `r = 3 + 4`); a hit sets the missile `hp = 0` and emits `blast {owner, item:'point_defence'}`, with no area damage.
9. **Shots.**
   - Each shot moves with a swept segment test from its previous to its current position against every ent circle `stats.radius + shot.r` (owner skipped), brute force (≤ 300 × 40).
   - A hit calls `ST.simHit.damage(..., kind)` and emits `hit`. Bolts are removed on hit; missiles detonate.
   - Caps follow `MAX_SHOTS`.
10. **dps and strength.**
    - `dps(e) = Σ over weapon mounts of (bolt: dmg·rate; beam: dmg; missile and mine: dmg/6 while ammo > 0)`.
    - `strength(e) = (hp + shield)·(1 + dps(e)/20)`.
    - These two functions are the only strength definition. WP-D's bluff and comply odds and WP-E's flee and fight decisions both call `strength`.

**Uses:** `ST.util.*`, `ST.equipment.get`, `ST.equipment.RULES`, `ST.hulls.get`; WP-E internal `ST.simHit.damage`.

### ST.simHit (sim-weapons-hit.js)

Purpose: damage, shields, ion disabling, regeneration, destruction with pods, crime detection with pending witnesses, pod scooping and collisions. Detection only: every legal consequence is an emitted event.

**Public API**

```js
ST.simHit = {
  damage(sim, world, target, amount, ion, attackerId, kind) → { shield, hull, disabled },
  regen(sim, ent, dt) → void,                           // called by ST.simFlight.move
  resolveDeaths(sim, world, r) → void,                  // phase 8
  pods(sim, world, r) → void,                           // phase 9
  collide(sim, world, r) → void,                        // phase 7
  jettison(sim, ent, cargoMap, hot, r) → Pod[],         // pods only; never touches world.player.cargo
  reportCrime(sim, world, crime, victimId, opts?) → 'now'|'pending'|'none',  // opts: { value?, x?, y? }
  flushPending(sim, world) → void,                      // phase 12
  legalKill(sim, world, victim) → boolean               // victim fair game for the player
};
```

**Rules**

1. **Damage.**
   - NPC → player damage is first multiplied by `AiParams.dmgMul`.
   - `absorbed = min(shield, amount)`, `shield −= absorbed`, `hp −= amount − absorbed`.
   - `ionLoad += ion·(shield > 0 ? 0.5 : 1)`.
   - Bookkeeping: `flags.lastHit = t`, `flags.attackedBy[a] = t`, `flags.firstHitBy[a] ??= t`.
   - The cloak breaks.
   - Events: `shield {state:'down'}` when the shield reaches 0; `hit` (from the caller).
2. **Ion disable.**
   - When `ionLoad ≥ ION_LIMIT·maxHp`: `disabled = clamp(ionLoad / ionDecay, ION_DISABLE_MIN, ION_DISABLE_MAX)` s, then `ionLoad = 0`, `energy = 0`.
   - Event `disabled {id, by, time}`; a running player jump charge is cancelled (`'ion'`).
3. **Player hits a non-hostile ent.**
   - The victim becomes hostile.
   - `reportCrime(victim.role ∈ {police, navy} ? 'attack_police' : 'assault', victim.id)`, at most once per victim per 30 s (`flags.assaultT`).
   - It is skipped when `legalKill(victim)` holds.
4. **legalKill(victim)** is true when one of these holds:
   - the victim is a pirate, or has `flags.wanted`;
   - the victim is a hunter that attacked the player first;
   - self-defence: `victim.flags.firstHitBy[1]` is unset or later than `player.flags.firstHitBy[victim.id]`, and the victim is not police or navy acting lawfully (player `wanted`/`fugitive` with the victim's faction);
   - **marque**: there is an issuer F, in `world.player.marque` key order sorted ascending, with `ST.law.hasMarque(world, F, victim.faction)`.

   A legal kill or hit raises no crime event. For marque legality D's jurisdiction rule still decides, so the sim emits the crime event anyway; see rule 6.
5. **Regeneration** (not while disabled).
   - Shield regenerates after `ST.hulls.RULES.shieldDelay` (3 s) without a hit, at `stats.shieldRegen`/s (fallback `shieldRegenFrac·maxShield`). Event `shield {state:'up'}` when full.
   - Energy regenerates at `stats.energyRegen`/s.
   - `ionLoad` decays by `ionDecay`/s; `disabled` counts down.
   - Hull heals at `stats.repairRate`/s after 10 s without a hit.
6. **Crime detection** (`reportCrime`).
   - Crime ids are WP-D's CRIMES: `assault`, `attack_police`, `murder`, `scan_refusal` (the sim emits only these four; `smuggling` and `piracy` come from dialogue effects).
   - Pirate victims, victims with `flags.wanted` and clan-faction victims never produce a crime.
   - A crime protected only by a marque is emitted with `marque: issuerKey` so that D can exempt it in the issuer's jurisdiction.
   - Witnesses: ents other than the victim and the player, not disabled, within `WITNESS_RANGE` of the crime position, role ∈ {police, navy, trader, civ}, with a major faction. A police or navy victim witnesses its own assault.
   - With a witness, emit now: `crime { by:1, crime, victimId, victimFaction, victimRole, victimHull, value, witnessed:true, victimSurvived: victim.hp > 0, witnesses: factionKey[] (distinct, first-seen order), marque, x, y, flags }`. Result `'now'`.
   - With no witness and the victim alive: push a `PendingCrime`. It is emitted with `witnessed:false, victimSurvived:true` when the victim docks, jumps out, despawns `'far'`, or 30 s pass with the victim alive. Result `'pending'`.
   - When the victim dies without a witness: pending records for it are dropped and nothing is emitted. Result `'none'`.
   - `value` (credits):
     - `assault`, `attack_police`, `murder`: `hull.price` of the victim;
     - `scan_refusal`: 0.
   - Stances are recomputed after every emitted crime.
   - The sim never calls `ST.law.*` side effects. Witness factions are informational: D's jurisdiction rule alone decides which factions are charged and at what multiplier.
7. **Destruction** (phase 8, every ent with `hp ≤ 0`).
   - `killer` = the ent that dealt the final damage (shot owner, collision partner), or 0.
   - Event `explode {id, x, y, size, hull, role, killer, flags}`.
   - Pods, per cargo line in goods order:
     - `q = floor(qty·r.range(0.35, 0.65))`, split into pods of at most 8, at most 8 pods per wreck;
     - pod `v = ent v·0.5 + random dir·r.range(20, 60)`;
     - `hot = victim.flags.hot || (killer === 1 && !legalKill && !marqueLegal)`, so marque-legal and self-defence kills drop clean cargo;
     - `pod.flags = { mission, mrole }` of the victim; one `pod` event each.
   - Event `kill { id, killer, byPlayer: killer === 1, role, hull, faction, name, size, bounty, bountyFaction, legal, flags:{mission, mrole}, x, y }`.
   - For a player kill of a lawful victim with `!legalKill(victim)`: `reportCrime('murder', id)`. This happens after `kill`, so a pending `assault` on the same victim is replaced by `murder` when witnessed, or dropped.
   - For a player kill of a pirate: the counter `world.flags['stsim.pk.' + systemId]` is updated (traffic rule 13) and `sim.flags.piratePauseUntil = t + PIRATE_PAUSE`.
   - Despawn reason `'destroyed'`; the target is cleared.
   - The sim does **not** touch `stats.kills`, bounty claims, reputation or missions. D's `onSimEvent` does all of that from the `kill` event.
8. **Pods** (phase 9).
   - Drag `exp(−0.5·DT)`; life `POD_LIFE`; cap `MAX_PODS` (the oldest is removed).
   - With `stats.tractor` (a range) and free cargo ≥ 1, pods in range move toward the player at 150/s.
   - Scooping: distance ≤ `stats.radius + 25` (+60 with `stats.cargoScoop`) and relative speed ≤ 150 (no limit with a cargo scoop).
     - `n = min(pod.qty, ST.ships.cargoFree(world.player))`;
     - if `n ≥ 1`: `ST.player.addCargo(world, commodity, n, 0, pod.hot)`, `pod.qty −= n`, event `scoop {id, by:1, commodity, qty:n, hot, flags}`;
     - if `n = 0`: `msg startrader.sim.cargo_full`, at most once per 3 s.
   - The `scoop` event is informational: no router adds cargo again.
   - NPCs in `loot` scoop into `ent.cargo` up to `stats.cargo`. Their hold becomes `flags.hot = true` if any pod was hot.
9. **jettison(ent, map, hot)** spawns pods (≤ 8 units each) behind the ent with `v = ent v − f·30 + random·20`. It never changes `world.player.cargo` (dialogue already removed it, see sim-hails) or `ent.cargo`; the callers do that.
10. **Collisions** (phase 7).
    - **Ship–ship** overlap: separate along the normal by the penetration, split by mass.
      - With `j = −(v_rel·n)`: if `j > 0`, apply restitution 0.3 impulses.
      - If `j > 40`, each ship takes `(j − 40)·0.4·2·m_o/(m_s + m_o)` damage. No crime; event `collide`.
    - **Ship–body**: push out to `b.r + radius`, zero the inward velocity, damage `(j − 60)·0.5` when `j > 60`.
    - **Star**: within `1.3·star.r`, 30 damage/s.
    - **Fuel scoop**: within `2.5·star.r` with `stats.fuelScoop`, `world.player.ship.fuel += 0.5·DT` up to `stats.fuel`.

**Uses:** `ST.util.*`, `ST.goods.LIST`, `ST.hulls.get`, `ST.hulls.RULES`, `ST.equipment.RULES`, `ST.ships.cargoFree`, `ST.player.addCargo`, `ST.law.hasMarque` (query only); WP-E internal `ST.simAi.params`.

### ST.simAi (sim-ai.js)

Purpose: per-role state machines that write `ent.ctl` every tick and decide every 15 ticks.

**Public API**

```js
ST.simAi = {
  STATES: ['idle','travel','dock','jumpout','patrol','scan','pursue','attack','flee','escort','loot','leave','wait'],
  step(sim, world, r) → void,                    // phase 3
  setState(sim, ent, state, opts?) → void,       // opts { target?, dest?, timer? }; stores flags.prevAi on 'wait'
  threatOf(sim, ent) → entId | 0,
  params(difficulty) → AiParams
};
```

**Rules**

1. **Steering every tick.**
   - `seek(dest)` = `ST.simFlight.steer` with `stop = land − 100` for a body.
   - `attackMove` = rule 3.
   - `fleeMove(threat)`: `face` = mean of the angle away from the threat and the outward radial angle; thrust 1; boost if available.
   - NPC jump and dock use `ST.simFlight` rule 9.
2. **Decisions** run when `(sim.tick + id) % DECIDE === 0`.
   - Disabled ents skip both steering and decisions.
   - While `sim.hail.from === id` the ent is in `wait`: `ctl` zero, facing the player.
3. **Attack pattern.**
   - `Rp = 0.55 ×` the shortest fixed primary range (fallback 400).
   - `d > 1.3·Rp`: face the lead point, thrust 1.
   - `d < 0.5·Rp`: break away for 1.5 s, facing `L ± 2.4` rad, thrust 1.
   - Otherwise face `L + strafe·0.35`, thrust 0.5; `strafe` flips every `r.range(2.5, 4)` s.
   - Fire when the aim error is < 6°, `d < range` and no friendly ent is within 6° and closer.
   - `fire2` when all of these hold: `d < 0.9 ×` missile range; ammo > 0; the last launch was ≥ 6 s ago; the target's shield is < 50 % or the role is hunter or navy.
   - A marauder drops a mine when the target is behind it (`|angle| > 2.6`) and within 400.
4. **Flee and fight** (each decision).
   - `ratio = Σ strength(self + friendly ents within 2 000) / Σ strength(threat + its allies within 2 000)`.
   - An ent flees when `hp/maxHp < fleeHp[role]` or `ratio < fleeRatio[role]·P.fleeMul`.
   - A fleeing ent docks if a dock is within 3 000 and it is not mass-locked; otherwise it jumps out.
5. **Trader.**
   - States `travel` → `dock` | `jumpout`.
   - Destinations: spawned at jump → a random dock; spawned at a dock → 60 % a ring point, 40 % another dock (if there are ≥ 2).
   - Under threat it fights when `ratio ≥ fight[temper]` and it has weapons, else it flees. `fight`: hot-tempered 0.8, shrewd 1.3, greedy 1.5, generous 1.5, jovial 1.5, naive ∞.
   - On the first attack: `msg startrader.sim.distress_call`; police within 5 000 enter `pursue` on the attacker.
   - `fleeHp` 0.6.
6. **Civ.** Never fights. Flees when a hostile is within 1 500 or it is hit. `fleeHp` 1.0.
7. **Police.**
   - **Patrol**: `patrol` through waypoints (each dock at `land + 800` at a random angle, 2 ring points, the belt mid-radius); next waypoint by `r.pick`; 3 s `idle` on arrival.
   - **Scan trigger**: the police ship is not in combat; the player is within `SCAN_TRIGGER`; `!sim.flags.scanned[f]`; the player's status is `clean`/`offender`; `sim.hail` is null.
     - Chance per decision: `0.01·(1 + susp)·P.scanMul`, with `susp` = [offender] + [hull drifter or corsair] + [security ≥ 4] + [rep < 0].
     - Then: `msg startrader.sim.scan_request`, state `scan`, approach to `SCAN_HAIL`, then `ST.simHails.request(..., 'police', { faction, reason:'scan' })`.
     - The player beyond 3 000 during the approach, at least 5 s after the request, counts as a refusal: `ST.simHit.reportCrime('scan_refusal', policeId)`, then `pursue`.
   - **Player wanted**: `pursue` to 1 200, then hail `police {reason:'surrender'}`, once per ent.
   - **Fugitive player, pirates, wanted NPCs**: `pursue` → `attack`. Against a `wanted` target, the ion disruptor is used first.
   - **Backup**: an attacking police ship with `ratio < 1` and `traffic.backup[f] < t` calls `ST.simTraffic.backup`.
   - `fleeHp` 0.2.
8. **Pirate.**
   - **Lurk**: state `idle`, drifting at 15/s, at a lurk point: the belt mid-radius at a random angle, or the lane point `lerp(dock, ringPoint, r.range(0.3, 0.7))`, always ≥ 2 000 from any dock.
   - **Target choice** (each decision): traders, civs and the player within 3 500, not disabled, not docking.
     - `score = value·ratio`, with `value = Σ qty·ST.goods.get(id).base + 500`.
     - Only candidates with `ratio ≥ 1.1·P.pirateNerve` are kept.
   - **The player is never attacked before a demand.**
     - The pirate closes to 900 in `pursue` (which mass-locks), then requests hail `pirate {reason:'demand', credits: round50(clamp(0.25·value, 200, 20 000)), share: 0.5}`.
     - While the player is charging a jump the request is refused and the pirate keeps pursuing without firing; if the charge completes, the player escapes.
     - It attacks only after the demand hail closed with `attack`, or when the player fires on it.
   - NPC targets are attacked directly.
   - **After a kill or a jettison**: `loot` (scoop pods within 2 000 for up to 25 s), then lurk, or `jumpout` at ≥ 80 % cargo.
   - **Boarding**: a marauder in `loot` boards a disabled NPC after 4 s within 60. The target's whole hold is jettisoned through `ST.simHit.jettison`; the marauder scoops it.
   - `fleeHp` 0.35, `fleeRatio` 0.6.
9. **Navy.**
   - Groups of 3: the leader (bastion if allowed, else warden) plus 2 `escort`s at `[0, ±(r_leader + 60)]` behind it. The group patrols ring points.
   - It attacks war enemies within 4 000.
   - **Warning**: frontline, player within 2 500, `rep(f) < 10`, once per system → hail `navy {reason:'warning'}`. After a `release` or `leave` outcome, a player still within 5 000 of the group after 60 s makes it hostile.
   - `fleeHp` 0.15.
10. **Hunter.**
    - It pursues the player from spawn.
    - At 1 500: hail `hunter {bounty}` once, then it attacks after the hail closes.
    - If the hail is refused (cooldown or busy), it attacks at 900.
    - `fleeHp` 0.25.
11. **Escort.** It follows the leader's offset and joins the leader's target. It becomes a free agent when the leader dies. With leader = player, it lasts until the player docks or jumps.
12. **Leave.** Travel to the nearest ring point and jump out, ignoring the player. **Loot**: rule 8 loot, then leave.
13. **Difficulty parameters (`AiParams`):**

| difficulty | dmgMul (NPC→player) | σ aim error | fleeMul | pirateNerve | scanMul | pirate pop × |
| --- | --- | --- | --- | --- | --- | --- |
| easy | 0.7 | 4.0° | 1.2 | 1.3 | 0.7 | 0.7 |
| normal | 1.0 | 2.5° | 1.0 | 1.1 | 1.0 | 1.0 |
| hard | 1.25 | 1.2° | 0.85 | 0.95 | 1.5 | 1.3 |

**Uses:** `ST.util.*`, `ST.goods.get`, `ST.law.status` (query), `ST.player.rep` (query); WP-E internals `ST.simWeapons.strength`, `ST.simHit.reportCrime`, `ST.simHit.jettison`, `ST.simHails.request`, `ST.simTraffic.backup`, `ST.simFlight.steer`, `ST.simFlight.canJumpAt`.

### ST.simTraffic (sim-traffic.js)

Purpose: population targets, the initial population, spawning and despawning, hull choice, cargo, mission specs, hunters, distress, backup, bounty assignment and starter protection.

**Public API**

```js
ST.simTraffic = {
  targets(sim, world) → RoleCounts,
  init(sim, world, r) → void,                     // called once by ST.sim.create
  step(sim, world, r) → void,                     // phase 10
  hullFor(sim, role, tier, r) → hullId,
  cargoFor(sim, role, hullId, r) → { [commodityId]: qty },
  backup(sim, world, caller, r) → Ent[],          // 0–2 police
  HULL_WEIGHTS                                    // frozen table of rule 11 (for the npcRoles test)
};
```

**Rules**

1. **Danger**: `info.danger = clamp(round((5 − security)/1.7 + stub.dangerBias·0.8) + diffMod, 0, 3)`, with `diffMod` easy −1, normal 0, hard +1.
2. **Day factor**: `dayF = 0.85 + 0.3·(ST.rng.seedOf(seed, 'traffic', systemId, floor(world.day)) / 2³²)`.
3. **Targets**, recomputed every 30 s:

| role | target |
| --- | --- |
| trader | `clamp(round((1 + 1.4·traffic)·dayF·(war ? 0.7 : 1)), 1, 9)` |
| civ | `clamp(round(0.5·traffic·dayF), 0, 3)` |
| police | `owner ? clamp(round(0.4 + security), 0, 6) + (player wanted/fugitive with owner ? 1 : 0) : 0` |
| pirate | `clamp(round((5 − security)·0.8·P.pirate), 0, 6) + (info.haven ? 1 : 0)` |
| navy | `war ? (frontline ? 6 : 3) : 0` |
| hunter | scheduled only (rule 7) |

   The sum is capped at 32: traders are reduced first, then civs, then pirates.
4. **Initial population** (in `init`).
   - Counts: `round(0.6·target)` traders, civs and police; `round(0.5·target)` pirates; all navy.
   - Placement uses ShipSpecs with `at:'point'`:
     - traders and civs at `lerp(origin, dest, r.next())`, in `travel`;
     - police at patrol waypoints;
     - pirates at lurk points (pairs, leader + wing, at tier ≥ 2);
     - navy on the ring (frontline: one owner group, one enemy group).
   - Nobody is placed within 3 000 of the player and no hostile within 5 000.
5. **Spawning** every `SPAWN_EVERY` s.
   - Role = the largest `target − count`; ties in the order trader, police, pirate, civ, navy. Spawn chance 0.6.
   - Pirates are skipped while `t < sim.flags.piratePauseUntil`.
   - Where they come from:
     - traders and civs: 50 % `at:{kind:'jump'}`, 50 % `at:{kind:'dock'}`;
     - police: `dock` at an owner dock;
     - pirates: `jump` ≥ 4 000 from the player, or `point` at a lurk point ≥ 6 000 away;
     - navy: `jump`.
   - No hostile appears within 5 000 of the player during `LAUNCH_GRACE`.
   - When `ST.sim.spawn` returns null, the spec waits in `traffic.queue`.
6. **Despawning.**
   - Dock and jump despawns come through their events.
   - `'far'`: more than `DESPAWN_FAR` from the player, not a mission ent, not hit for 30 s.
   - `'surplus'`: when `count > target + 1`, the farthest non-combat ent of that role beyond 8 000, one per period.
   - Mission ents are never removed by traffic.
7. **Hunters.**
   - At init, when the player is `wanted`/`fugitive` with any faction of `ST.factions.list(seed, g)`: `p = min(0.6, Σ levelN·0.15 + Σ bounty/20 000)` (wanted 1, fugitive 2).
   - With that chance, queue 1 hunter (2 if fugitive and danger ≥ 2) at `t + r.range(20, 60)`.
   - Hunters spawn at the ring point nearest the player that is ≥ 4 000 away.
8. **Distress.**
   - Once per system, with chance 0.06 at init: a disabled civ (or trader, 50 %) with `disabled: 1e9` and `flags.distress = { trap: r.chance(0.15 + 0.07·(5 − security)) }` at a lane point ≥ 4 000 from the player.
   - The player within 3 000 triggers hail `distress`.
   - A trap springs on an `ambush` outcome, or with the player within 900 before the hail opens: 2 pirates spawn `at:{kind:'near', dist:1200}`, hostile.
9. **Missions.**
   - `init` calls `ST.missions.spawnFor(world, sim)` **exactly once**. It is the only caller in the game; F does not call it.
   - Each returned ShipSpec is queued at `t + (spec.delay || 0)`.
   - Mission ents count toward `MAX_SHIPS` but not toward targets.
   - Specs created later by WP-D (`ST.missions.watch`) are spawned by flow through `ST.sim.spawn`.
10. **Backup.**
    - At most once per faction per 60 s.
    - 2 police (1 at security ≤ 2) launch from the nearest owner dock, or jump in at the ring point nearest the caller, in `pursue` on the caller's target.
    - `alarm {level:'danger', reason:'police'}` when the target is the player.
11. **Starter protection.** While `sim.flags.starter && t < STARTER_GRACE`, or always on easy:
    - pirate and hunter tier ≤ 1;
    - no marauder;
    - pirate target −1 (minimum 0);
    - pirate tier-0 mounts carry no missile ammo (weapons rule 1).
12. **Hull weights** (`hullFor`, `d` = tier). Only hulls whose `npcRoles` contain the role; any other entry is a contract error that the test catches.

| role | weights |
| --- | --- |
| trader | sparrow 3, mule 4, packhorse 3, caravel 2, drifter 1, leviathan 1 + 0.3·d, argosy 0.3 |
| civ | sparrow 3, stiletto 1, mule 1 |
| police | lancer 3, warden 1 + d |
| pirate | corsair 4, wasp 2, drifter 1, marauder 0.5 + d (0 under starter protection) |
| navy | warden 2, lancer 2, bastion 1 |
| hunter | wasp 2, corsair 2, stiletto 1 |

13. **Bounty.**
    - Pirates: `bounty = ST.law.npcBounty(hullId, tier, r) × soft`, `bountyFaction = info.owner || r.pick(info.majors)`.
    - `soft = 0.25` when the counter `world.flags['stsim.pk.' + systemId]` (encoded `floor(day)·100 + count`) belongs to today with `count ≥ 3`, else 1.
    - The bounty is written into the ShipSpec. Mission specs keep their own bounty.
    - E has no bounty formula of its own.
14. **Cargo** (`cargoFor`).
    - Traders: 1–3 commodities weighted by the origin dock economy's `prod`, filled to `r.range(0.4, 0.9)·cargo`. A drifter trader carries illegal goods with chance 0.5 (`hot` false).
    - Pirates: 0–30 % of capacity in random goods, illegal allowed; `flags.hot` true.
    - Police and navy: empty.
    - Credits: trader `irange(200, 2 000)·size`, pirate `irange(100, 1 500)`.

**Uses:** `ST.util.*`, `ST.rng.seedOf`, `ST.hulls.LIST`, `ST.hulls.get`, `ST.goods.LIST`, `ST.goods.get`, `ST.galaxy.dock`, `ST.factions.list`, `ST.law.status`, `ST.law.npcBounty`, `ST.missions.spawnFor`; WP-E internals `ST.sim.spawn`, `ST.sim.jumpPoint`.

### ST.simHails (sim-hails.js)

Purpose: hail admission, the Hail state machine (incoming → open → closed), and the **sim-only** effects of dialogue outcomes. World effects (pay, give, take, scan, settle, crimes) are applied by WP-D's dialogue and never here.

**Public API**

```js
ST.simHails = {
  KINDS,                                            // frozen list of outcome kinds below
  request(sim, world, ent, kind, data) → boolean,   // NPC asks to hail the player
  open(sim, world, ent, kind, data) → boolean,      // player-initiated (hail, board): straight to 'open'
  tick(sim, world, r) → void,                       // phase 11
  apply(sim, world, outcome: SimOutcome) → { ok, closed }   // ok false = unknown kind or bad payload, no change
};
// Hail.data per kind:
//  pirate { reason:'demand'|'boarded', credits, share }   police { faction, reason:'scan'|'surrender' }
//  trader { reason:'greet'|'help' }   distress { trap }   hunter { bounty }
//  navy { faction, reason:'warning' }   player { reason:'open'|'board', role }
```

**SimOutcome** (binding row list; WP-D's D.4.4 sends exactly these shapes, any number before one `close`):

| kind | payload | sim effect (partner = `ent(sim, hail.from)`) |
| --- | --- | --- |
| `release` | — | partner resumes `hail.prev` |
| `leave` | `{ calm?: boolean }` | partner `leave`; stance neutral for 120 s, or for the visit when `calm` (`flags.calm`) |
| `attack` | — | partner stance hostile, `attack` on the player; its escorts join |
| `flee` | — | partner `flee` |
| `loot` | — | partner `loot` (scoops pods within 2 000), then leave |
| `escort` | — | partner `escort` with leader = player |
| `stance` | `{ stance, calm?: boolean }` | partner stance set (calm: for the visit) |
| `jettison` | `{ from:'player'|'partner', cargo: { [id]: qty }, hot }` | pods via `ST.simHit.jettison`; `from:'partner'` also subtracts from `partner.cargo` |
| `cargo` | `{ dir:'toPartner'|'fromPartner', cargo: { [id]: qty } }` | adjusts `partner.cargo` only (dialogue moved the player's side) |
| `credits` | `{ n }` | `partner.credits += n` (`n` may be negative; floor 0) |
| `reinforce` | `{ role:'police'|'pirate'|'navy', n: 1..3 }` | `n` ships `at:{kind:'near', id: partner or player, dist: 1 500–2 500}`; pirates hostile in `attack`, police `pursue` on the player |
| `spawn` | `{ specs: ShipSpec[] }` | `ST.sim.spawn` each (`SPAWN_MIN` ignored) |
| `damage` | `{ target:'player'|'partner', amount, ion? }` | `ST.simHit.damage` with attacker = partner (or the player) |
| `warn` | `{ text: TextRef, level?: 'info'|'warn'|'alert' }` | `msg` event after close |
| `rescue` | — | partner `disabled = 0`, `ionLoad = 0`, `flags.distress = null`, then `leave` |
| `ambush` | — | traffic rule 8 trap: 2 hostile pirates near the player |
| `close` | `{ cool?: seconds }` | `sim.hail = null`, `flags.hailCool = t + (cool ?? HAIL_COOL)`, event `hail {state:'closed'}`, queued `warn` messages, stance recompute; a partner still in `wait` resumes `hail.prev` |

**Rules**

1. **request** is allowed only when all of these hold:
   - `sim.hail` null, `t ≥ flags.hailCool`, `sim.end` null;
   - the player is not docking and not charging a jump;
   - the ent is not disabled (except for `distress`);
   - distance ≤ `COMM_RANGE`;
   - `!ent.flags.hailed[kind]`.

   A refused pirate demand keeps the pirate in `pursue` without firing (sim-ai rule 8).
2. **On success**:
   - `sim.hail = { from: id, kind, state:'incoming', data, t: 0, prev: ent.ai.state }`;
   - the ent enters `wait`; `flags.hailed[kind] = true`; event `hail {from, kind, state:'incoming'}`;
   - a police scan sets `sim.flags.scanned[f] = true`.
3. **tick.**
   - In `'incoming'`: `t += DT`; at `HAIL_INCOMING` the hail becomes `'open'` (event `hail {state:'open'}`).
   - If the partner dies, despawns or ends up more than 6 000 away first: event `hail {state:'cancel'}`, `sim.hail = null` and the cooldown starts.
   - While `'open'`, `step` is a no-op.
4. **Trader greetings**: per decision, a trader within 1 200 with a non-hostile stance has chance 0.02, at most one per 90 s (`flags.lastGreet`).
5. **open** (from `ST.sim.hail` / `ST.sim.board`): opens directly in `'open'` with kind `'player'` and `data.reason 'open'|'board'`. `HAIL_COOL` does not apply.
6. **apply.**
   - It only acts while `sim.hail` is set; otherwise it returns `{ ok:false }`.
   - Outcomes are applied immediately in the order received. Effects on a missing partner are skipped, but `close` still works.
   - Only `close` clears `sim.hail` and returns `closed: true`.
   - Unknown kinds return `{ ok:false }` with no state change and no throw.
   - The sim never calls `ST.player.*`, `ST.law.*` or `ST.missions.*` here.
7. **Freeze guard.** While `sim.hail.state === 'open'`, the sim waits indefinitely. WP-D guarantees that every conversation ends in `close` (dialogue.choose forwards it), and `ST.flow` offers an always-present "end transmission" that sends `{ kind:'close' }`.

**Uses:** WP-E internals `ST.sim.spawn`, `ST.sim.ent`, `ST.simHit.jettison`, `ST.simHit.damage`, `ST.simAi.setState`, `ST.simTraffic`; `ST.util.*`.

### SimEvent list (binding for HUD, views, audio, flow, law and missions)

| type | payload |
| --- | --- |
| `fire` | `id, mount, kind ('bolt'|'beam'|'missile'|'mine'), item, x, y, heading, color` |
| `hit` | `target, by, x, y, dmg, shield (bool: fully absorbed), kind` |
| `shield` | `id, state ('down'|'up')` |
| `disabled` | `id, by, time` |
| `blast` | `x, y, r, owner, item` |
| `collide` | `a, b (entId or bodyId), x, y, impact` |
| `explode` | `id, x, y, size, hull, role, killer, flags` |
| `kill` | `id, killer, byPlayer, role, hull, faction, name, size, bounty, bountyFaction, legal, flags:{mission, mrole}, x, y` |
| `crime` | `by:1, crime ('assault'|'attack_police'|'murder'|'scan_refusal'), victimId, victimFaction, victimRole, victimHull, value, witnessed, victimSurvived, witnesses, marque, x, y, flags` |
| `death` | `id:1, killer, pod (bool)` |
| `spawn` | `id, role, hull, how ('jump'|'dock'|'appear'), x, y, flags` |
| `despawn` | `id, reason ('dock'|'jump'|'far'|'destroyed'|'surplus'), flags` |
| `jumpin` | `id, x, y, heading, gate` |
| `jumpout` | `id, x, y, toS (player only, else null), gate, flags` |
| `dock` | `id, dockId, flags` |
| `launch` | `id, dockId, flags` |
| `pod` | `id, x, y, commodity, qty, hot, from` |
| `scoop` | `id (pod), by, commodity, qty, hot, flags` |
| `board` | `id, target, ok, flags` |
| `hail` | `from, kind, state ('incoming'|'open'|'closed'|'cancel')` |
| `msg` | `text: TextRef, level ('info'|'warn'|'alert')` |
| `alarm` | `level ('warn'|'danger'), reason ('hostile'|'missile'|'hull'|'mass_lock'|'police')` |
| `charge` | `state ('start'|'cancel'|'done'), need, reason?` |
| `cruise` | `on, reason` |
| `warp` | `speed, reason` |

**Routing (binding for WP-F):** for every drained event, in array order:
1. if `type ∈ {crime, kill}` → `ST.law.onSimEvent(world, ev)`;
2. then → `ST.missions.onEvent(world, ev)` (D filters types).

Each event is routed exactly once.

`death` → `ST.world.death`. `sim.end` → `ST.world.land`/`jump`/`gateJump`. No other module calls law or missions with sim events.

### Texts

The prefix is `startrader.sim.`. WP-E writes every key into `assets/startrader/i18n/en/e.json`. Core code emits only `TextRef`s in `msg` events and `reason` codes; the HUD maps `reason` to `startrader.sim.reason.<code>`.

- `reason.<code>`: `mass_lock, near_body, too_far, too_fast, hostiles, refused, disabled, charging, range, fuel, no_gate, gate_far, gate_fee, no_dock, no_target, not_disabled, busy, unsafe, no_nav, docking, ended, fire, hit, gravity, ion, manual, no_cloak, no_energy` (28 keys).
- `ap.{off,arrived,engaged}`, `cruise.{on,off}`, `warp.{on,off}`, `jump.{charging,cancelled,ready}`, `dock.{granted,auto}`, `cloak.{on,off}` (15 keys).
- `cargo_full, distress_call, backup_called, disabled_self, shield_down, hull_critical, missile_lock, scooped, scan_request, spawn_failed, reinforcements` (11 keys). `scooped` takes `{qty}` and `{commodity}`; the HUD fills the name through `ST.goods.nameKey`.
- `role.<role>` × 7, `stance.<stance>` × 3 (10 keys).
- Estimate: about 64 keys. Hail conversation texts and `warn` outcome texts belong to WP-D.

### Tests (`scripts/test-startrader-sim.mjs`, each prints `PASS <name>`)

Unit checks:
- `sim.bodies.fixed`: positions equal orbit/angle (moons relative to the parent); the gate is placed by its hash; the ring clears every body by 2 500.
- `sim.create.dock`: player at `land + 60` outward; `launch` emitted; no hostile within 5 000.
- `sim.create.jump`: player at `jumpPoint(fromS)`; `canJump.ok` at once; `jumpin` emitted.
- `sim.flight.cap`: thrust 1 for 10 s ends within 1 % of `stats.speed` and never above `1.001·cap`; reverse ≥ −0.35V.
- `sim.flight.boost`: the afterburner raises the cap to `afterburnerMult·V` and drains `afterburnerEnergy`/s.
- `sim.flight.cruise`: cruise reaches 7.9V within 3 s; a hostile at 1 400 gives `cruise {on:false, reason:'mass_lock'}` and ≤ 1.05V within 1.5 s.
- `sim.warp.rules`: `setSpeed(4)` refused with a hostile at 4 000; accepted when clear; drops to 1 when a missile targets the player.
- `sim.autopilot.body`: arrives inside `land` at ≤ 40 within `d/(8V) + 30` s with no body collision.
- `sim.dock.rules`: too fast / too far / hostiles / `canDock` false give the matching reasons; ok → `dock` after 180 ticks and `end.kind === 'dock'`.
- `sim.jump.charge`: refused near a body; ring charge done in 180 ticks; 360 ticks when started mass-locked; 180 ticks when a hostile arrives after the start; an ion hit cancels.
- `sim.rules.source`: changing `ST.hulls.RULES.shieldDelay` and `ST.equipment.RULES.ionDecay` in the sandbox changes sim behaviour (no duplicated constants).
- `sim.weapons.assist`: a target 5° off the nose is hit; 7° off is missed by a fixed gun; a turret hits at 90°.
- `sim.weapons.blast`: blast damage at `d = blast/2` equals `dmg/2`, at the edge 0; missile life = `range/speed·1.25`.
- `sim.weapons.ecm_mine_pd`: an ECM roll happens once at ≤ 400; a mine triggers at hull edge + 70; a PD turret kills a seeker before impact.
- `sim.damage.order`: shield absorbs first; regeneration starts after 180 ticks; ion disable lasts `clamp(load/8, 6, 30)` s.
- `sim.strength.single`: `strength` matches the formula; `ST.simAi` decisions and WP-D (when loaded) use the same function object.
- `sim.pods.scoop`: needs free cargo; a partial scoop leaves the rest; hot is kept; pod flags carry mission ids.
- `sim.contacts.shape`: fields present, sorted by distance, cloaked ship hidden beyond 400.
- `sim.target.cycle`: next/prev/hostile/nearest/clear semantics.
- `sim.spawn.kinds`: each `at.kind` (`body, belt, jump, near, dock, point`) places as rule 7; `disabled`, qty-map `cargo` and `flags.mrole` are copied; unknown kind → null.
- `sim.hull.npcRoles`: every hull in `HULL_WEIGHTS[role]` has `role` in `ST.hulls.get(h).npcRoles`.
- `sim.loadout.delegated`: NPC fits equal `ST.ships.loadout(hull, role, tier, r)` for the same rng state.
- `sim.traffic.cap`: 20 000 ticks with repeated backup never exceed 40 ships; no traffic spawn within 3 000; counts converge within ±1.
- `sim.spawnFor.once`: a stub `ST.missions.spawnFor` is called exactly once per `create`; no other `ST.missions.*` is called during 3 000 ticks.
- `sim.world.writes`: across a scripted combat, kill, scoop and hail run, only the paths of sim rule 23 differ in `world`; `stats`, `legal`, `rep` and `missions` are unchanged.
- `sim.hails.kinds`: every kind in `KINDS` is accepted; only `close` clears the hail; an unknown kind returns `ok:false` without change; `apply` with no hail returns `ok:false`.
- `sim.json`: `JSON.parse(JSON.stringify(sim))` deep-equals sim after 1 000 combat ticks.
- `sim.files.size`: every WP-E file has fewer than 1 000 lines.
- `sim.perf`: 40 ships + 200 shots for 600 ticks; prints the mean; fails above 3.0 ms per tick (budget 1.5 ms).

Scenario checks:
1. `scenario.pirate.refuse`: the demand hail opens; `attack` + `close` → pirate hostile, fires within 300 ticks, the player's shield drops.
2. `scenario.pirate.surrender`: `jettison {from:'player', cargo:{ore:10}}`, `loot`, `close` → 10 ore pods appear (world cargo untouched by the sim); the pirate scoops them and jumps out; no shot is fired.
3. `scenario.pirate.toll`: `credits {n:500}`, `leave {calm:true}`, `close` → partner credits +500, neutral for the visit, `world.player.credits` unchanged by the sim.
4. `scenario.pirate.no_ambush_charge`: a player charging a jump when a pirate arrives gets no hail and no shot, and jumps after 180 ticks.
5. `scenario.starter.survive`: a passive sparrow 600 from a tier-0 corsair in `attack` (normal) is alive at tick 240 for seeds 1–5.
6. `scenario.police.refuse_scan`: the player runs beyond 3 000 during the approach → exactly one `crime {crime:'scan_refusal', by:1}`; police `pursue`.
7. `scenario.trader.flee`: the player shoots a naive trader → stance hostile, `flee`, distress `msg`, the trader jumps out (or docks) within 40 s.
8. `scenario.pirate.bounty`: the player destroys a pirate → exactly one `kill {byPlayer:true, bounty > 0, faction, hull, flags}`, no `crime`, clean pods.
9. `scenario.murder.witness`: destroying a trader with police at 2 000 → `crime murder, witnessed:true, victimSurvived:false`; with no witness → no crime; a surviving unwitnessed victim → `assault` after 30 s with `victimSurvived:true`.
10. `scenario.marque.pods`: with a marque against the victim's faction, the trader's pods are not hot and the `crime` event carries `marque`.
11. `scenario.ion.board`: an ion disruptor disables a trader; `board` opens; `cargo {dir:'fromPartner'}` + `close` empties `partner.cargo` lines; no world write by the sim.
12. `scenario.police.backup`: a wanted player beating one police ship (ratio < 1) → 2 police within 2 s; a second call within 60 s spawns none.
13. `scenario.hunter.arrival`: a fugitive arriving by jump gets a hunter within 60 s, then its hail, then an attack.
14. `scenario.bounty.soft`: after 3 player pirate kills in one day, new pirate specs carry `0.25 ×` the `npcBounty` value and the pirate respawn pauses 60 s.
15. `integration.kill.once`: with WP-D loaded, routing the drained events as specified (law.onSimEvent, then missions.onEvent) produces exactly one bounty claim and `stats.kills +1` per kill. It prints `SKIP` until `ST.law.onSimEvent` exists; the coordinator gate requires `PASS`.
16. `scenario.determinism`: two sims from `deepCopy(world)` with the same scripted input match after 3 000 steps; a `deepCopy(sim)` taken at step 1 500 replays to the same state.

### Risks

- The units of `Hull.turn`/`accel` and the `Item.weapon` fields, and the RULES key names, are owned by WP-A. A mismatch breaks flight feel and combat balance; `sim.rules.source` and a unit check guard them.
- An open hail freezes the sim until `close`. This depends on WP-D always forwarding `close` and on WP-F's always-present end-transmission action; `sim.hails.kinds` covers only the sim side.
- Routing discipline: any second caller of `ST.law.crime`, `onSimEvent` or `missions.onEvent` for sim events double-applies. `sim.world.writes` and `integration.kill.once` catch it only when the full core is loaded.
- Starter balance depends on A's sparrow stats and C's tier-0 pirate loadout. `scenario.starter.survive` pins the outcome, not the numbers.
- Warp ×4 runs 4 ticks per frame (up to 6 ms worst case). It is allowed only with no hostiles near, and AI decisions are staggered.
- `sim-ai.js` is the largest file. The `sim-ai-roles.js` split is pre-planned at 950 lines.

### API additions

- `ST.sim.C`: sim-only constants for HUD, views and tests (catalogue rules are read from A and C).
- `ST.sim.toggleCloak(sim)`: the cloak is fittable and needs an action (drain from `ST.equipment.RULES.cloakDrain`).
- `ST.sim.jumpPoint(sim, toS)`: map, HUD and autopilot share the ring point.
- `ST.sim.hostile(sim, a, b)`: NPC vs NPC hostility for views and tests.
- New file `sim-flight.js` with `ST.simFlight.{input, autopilot, move, steer, avoid, cruiseAllowed, canJumpAt, requestJump, requestDock}`: keeps `sim.js` under 1 000 lines.
- New file `sim-weapons-hit.js` with `ST.simHit.{damage, regen, resolveDeaths, pods, collide, jettison, reportCrime, flushPending, legalKill}`: keeps `sim-weapons.js` under 1 000 lines.
- `ST.simWeapons.{mounts, fire, shots, dps, strength}`: `strength` is the single strength formula that WP-D calls.
- `ST.simAi.{STATES, step, setState, threatOf, params}`: internal phases exposed for tests and cross-file use.
- `ST.simTraffic.{targets, init, step, hullFor, cargoFor, backup, HULL_WEIGHTS}`: same reason. `fitFor` was **removed** (fits come from `ST.ships.loadout`).
- `ST.simHails.{KINDS, request, open, tick}` and `apply → { ok, closed }`: kind-based outcome dispatch.
- Shape additions:
  - `Sim.info`, `Sim.end`, `Sim.flags`, `Sim.jump.{gate, rate}`, `Sim.traffic.{targets, queue, backup}`;
  - `Ent.ctl`, `Ent.cargo` qty map, `Ent.flags.{mission, mrole, hot, firstHitBy, calm}`;
  - `Mount.{aim, beam, pd}`, `Shot.{item, age, armed, hp}`, `Pod.{from, flags}`, `Hail.{t, prev}`, `Input.boost`;
  - new types `Contact`, `ShipSpec` (D's, plus `at.kind 'point'`), `Dest`, `SimOutcome`, `SimInfo`, `RoleCounts`, `PendingCrime`.
- SimEvent types added to Part 0's list: `disabled`, `blast`, `collide`, `death`, `board`, `warp`. Removed: `scan` (scans are dialogue effects).

### Requests to other work packages

- **A**:
  - Expose the RULES keys listed above: `ST.hulls.RULES.{shieldDelay, shieldRegenFrac, sensorBase}` and `ST.equipment.RULES.{ionDecay, ecmRange, mineTrigger, missileLifeMul, afterburnerMult, afterburnerEnergy, cloakDrain}`, with blast falloff linear to 0.
  - `point_defence.weapon.pd = true`; the item value of `ecm` = 0.6.
  - Units: `turn` rad/s, `accel` units/s², `speed` units/s, `rate` shots/s, beam `dmg`/`energy` per second, `homing` rad/s; optional `weapon.blast`.
  - Make sure the `npcRoles` match `ST.simTraffic.HULL_WEIGHTS`.
  - Recommended: sparrow hp 140 / shield 80.
- **A/B**:
  - Fuel invariant: scale `stats.fuel` with jump drive range, or let `ST.routes.plan` check the per-hop tank (the sim only calls `ST.routes.check`).
  - Galaxy `x, y` are y-up.
  - `Body.angle` in radians.
- **C**:
  - `ST.ships.loadout(hullId, role, tier 0..3, rng) → ShipState.fit` is the only NPC fit table.
  - `ST.ships.stats` returns the ShipStats fields listed above, computed with A's RULES.
  - World events are named `docked`/`launched`/`arrived`/`death`.
  - Every scenario start fit includes `escape_pod` (or a free 30-day insurance policy).
  - `ST.player.record(world, 'kills', 1)` is called by WP-D's `onSimEvent`, not by WP-E.
- **D**:
  - `ST.law.onSimEvent(world, ev)` is the only consumer of `kill` and `crime`. It reads the field names of the SimEvent table (`id, faction, hull, role, killer, byPlayer, bounty, bountyFaction, flags.mrole`; crime: `crime, victimId, victimFaction, victimRole, victimHull, value, witnessed, victimSurvived, witnesses, marque`).
  - CRIMES ids include `scan_refusal`.
  - Add `ST.law.npcBounty(hullId, tier, rng) → credits` (the only bounty formula; `[500, 1 400, 3 500, 8 000][size] × 0.8–1.5`).
  - D's var builders call `ST.simWeapons.strength`.
  - Dialogue outcomes use exactly the SimOutcome rows and always end with `{kind:'close'}`.
  - `jettison` and `cargo` outcomes are sent after dialogue has updated `world.player.cargo`.
  - ShipSpec as defined here.
  - `ST.missions.spawnFor` has no side effects that matter if it is called before any event.
- **F**:
  - Route each drained event once: `ST.law.onSimEvent` for `crime`/`kill`, then `ST.missions.onEvent`.
  - Delete every `ST.law.crime` call and the `spawnFor` calls in T6/T10.
  - Spawn `ST.missions.watch` specs with `ST.sim.spawn`.
  - `endComm` only hides the comm screen and resumes.
  - Offer an always-present "end transmission" that sends `{kind:'close'}` through `ST.dialogue.choose`.
  - Step at 1/60 s with a 0.25 s clamp; advance days by `ticks·DT/144`; pass `opts.hardpoints`.
- **G**: the comm overlay's `onClose` passes nothing to `ST.simHails.apply`.
- **J**: `Input.boost` (Shift) and the cloak key (K); the HUD shows `charge`, `cruise`, `warp` and `alarm`.
- **J/L**:
  - Read `ev.crime` and `ev.by` on `crime` events.
  - L picks Strudel situations from `sim.alert` (0.3 tension, 0.6 combat) and the `alarm` events.
- **Coordinator**: add `sim-flight.js` after `sim.js` and `sim-weapons-hit.js` after `sim-weapons.js` to the 0.4 loader list.

### Review notes

1. Crimes triple-applied: E only emits `crime` with D's E1 payload plus `by:1`, using CRIMES ids (`scan_refusal`). The direct `ST.law.crime`/`scan` calls are removed. Witness factions are informational, and D's jurisdiction rule decides. F routes once (Requests to F).
2. Kills double-rewarded: E has no kill side effects. The `kill` payload is `{id, killer, byPlayer, role, hull, faction, bounty, bountyFaction, flags, x, y, …}`, and D's `onSimEvent` does claims, rep, `record` and bounties.
3. Mission events duplicated: phase 12 forwarding removed; F is the single forwarder after `law.onSimEvent`. Ent events carry `flags {mission, mrole}`. C's world events are renamed via request.
4. Mission spawns: `ST.sim.spawn` takes D's ShipSpec (`body/belt/near/dock/jump` + `point`, `dist`, `disabled`, `flags.mrole`, qty-map cargo, optional `delay`). Only `simTraffic.init` calls `spawnFor` (test `sim.spawnFor.once`); F spawns `watch()` specs via `ST.sim.spawn`.
5. Hail outcomes: `apply` dispatches on `kind` over the SimOutcome table; only `close` clears the hail. The old Outcome type and its credits/scan/crime/world branches are dropped; F and G no longer call `apply` on close.
6. Constants: catalogue values are read from `ST.hulls.RULES`, `ST.equipment.RULES` and C ShipStats (A's values: delay 3 s, decay 8/s, ECM 400 at 0.6, mine 70, falloff to 0, missile ×1.25, PD as a turret weapon, afterburner 1.6/22, cloak 30, sensor 6 000). `ST.sim.C` keeps sim-only values. The fuel invariant is a request to A/B.
7. Loadouts: `fitFor` is deleted and fits come from `ST.ships.loadout`. Hull weights excluded by `npcRoles` (warden-hunter, stiletto-trader, sparrow-pirate) are removed; the test `sim.hull.npcRoles` guards it.
8. Single router: same resolution as 1–4. Pending-witness logic kept, emitting only; `spawnFor` is called once inside create (via traffic init). F's extra calls are removed by request.
9. File size: added `sim-flight.js` (flight, cruise, autopilot, avoidance, jump, docking) and `sim-weapons-hit.js` (damage, deaths, pods, collisions, crimes), both pre-registered, with budgets and a `sim.files.size` test.
10. Same as 8. Finding 10's "specs via opts" variant is rejected in favour of findings 4 and 8 (one owner inside create), so the sim stays free of mission `onEvent`. `integration.kill.once` added.
11. Marque: the "at war" exemption is removed. Exemption is decided by D's rule 4 with `hasMarque`; the crime event carries `marque`. Marque-legal and self-defence kills drop non-hot pods.
12. New-player deaths:
    - pirates always demand first and never attack a charging player;
    - the charge rate is fixed at its start (a pre-lock charge keeps 1×);
    - starter protection (tier ≤ 1, no marauder, −1 pirate, no tier-0 missiles for 120 s);
    - escape pod and sparrow buff requested from C and A;
    - scenario tests `starter.survive` and `no_ambush_charge`.
13. Bounty and strength: E calls `ST.law.npcBounty` (D addition requested) with a soft cap (25 % after 3 kills per system and day) plus a 60 s pirate respawn pause. `ST.simWeapons.strength` is the single formula (`/20`, as in D) and D calls it.

## Part F — App shell, flow, UI kit, title, hub and market (WP-F)

WP-F owns ten JS files: `ui-kit-text.js`, `ui-kit.js`, `ui-kit-icons.js`, `flow-space.js`, `flow.js`, `app.js`, `screens-title.js`, `screens-menus.js`, `screens-hub.js` and `screens-market.js`. It also owns `ui/css/desktop-app-startrader.css`, `assets/startrader/i18n/en/f.json` and `scripts/test-startrader-ui.mjs`.

Loader positions (a coordinator request, see "API additions"):
- `ui-kit-text.js`, `ui-kit.js` and `ui-kit-icons.js` replace row 36 in that order, before `input.js`.
- `screens-menus.js` comes right after `screens-title.js`.
- `flow-space.js` comes right before `flow.js`.

As owner of the flow, WP-F also fixes the **presentation contract** (View, HUD, Input) in the `ST.flow` section. J and K implement it word for word, and it replaces the `View` line of Part 0.12.

General rules for every F file:
- **No DOM work at load time.** Nothing touches `document` or `window` while a file loads. Every F file therefore loads in the Node `vm` sandbox (with `Intl` added).
- **Forbidden tokens.** No `.innerHTML`, `http://`, `https://`, `eval`, `new Function` or `import(`. The only `fetch(` is the dictionary loader in `app.js`.
- **Text.** Every visible string goes through `t`, `fill` or `text`. `kit.confirm` never takes a bare string, so no F file contains `confirm('…')` or `alert('…')` with a single literal (repo lint `ui/i18n_lint_test.go:27-30`).
- **Music.** All music comes from `ST.music`, the Strudel frame host of WP-L. It uses the same vendor engine `/js/vendor/strudel/strudel.js` as Synth Studio, running in its own sandboxed frame. F never creates an `AudioContext`, never loads Strudel into the page and never plays music any other way.
- **Sound effects.** F uses only cue names from `ST.sfx.NAMES`: `click`, `tab`, `error`, `buy`, `sell`. Every flight sound comes from `ST.sfx.eventSound`.

---

### ST.kit (ui-kit-text.js, ui-kit.js, ui-kit-icons.js)

**Purpose.** `ST.kit` is the DOM toolkit for all screen work packages (F, G, H, J): the `el` helper, the widgets, the locale formatters, the `TextRef` resolver and the art-backed icons. It is split for the line budget:
- `ui-kit-text.js` holds the pure part, `format`, `makeText` and `maxAffordable` (about 260 lines, Node-tested).
- `ui-kit.js` holds `el`, `create` and the widgets (about 720 lines).
- `ui-kit-icons.js` holds the icon canvases (about 200 lines).

Each file merges its members into `ST.kit` (`ST.kit = ST.kit || {}` and then per-member assignment), and none of them overwrites another file's member.

**Public API**

```js
// ui-kit-text.js (pure)
ST.kit.format = { create(locale, fill) → Fmt, STARDATE_EPOCH: 3127 };
ST.kit.makeText(opts: TextOpts) → { t, fill, text };
ST.kit.maxAffordable(totalFor: (q) => number, limit: int, credits: int) → int;
// ui-kit.js
ST.kit.el(tag, props: ElProps, children) → HTMLElement;
ST.kit.create(opts: KitOpts) → Kit;              // one Kit per window session
ST.kit.SHARED_CLASSES: string[];
// ui-kit-icons.js
ST.kitIcons = { attach(kit, opts: KitOpts) → void };   // adds goodsIcon, equipIcon, emblem, icon to kit

ElProps = {
  className?: string | (string|false|null)[],
  text?: string | number,
  attrs?: { [name]: string | number | boolean | null },  // true → '', false/null → omitted; 'style', 'class', /^on/ ignored
  data?: { [camelName]: string | number },
  style?: { [cssProp]: string },                          // values containing 'url(' are ignored
  on?: { [eventName]: (ev) => void },                     // addEventListener(name, fn, { signal })
  signal?: AbortSignal, ref?: (node) => void
};
// children: Node | string | number | null | false | undefined, or an array of these (falsy entries dropped)

KitOpts = { t, fill, text, fmt: Fmt, locale, signal, sfx /* sfx instance or null */,
            layers: { modal, toast }, reduced: () => boolean };

Kit = {
  el, t, fill, text, fmt,
  button(o) → HTMLButtonElement,   // o: { label?, labelKey?, kind?: 'primary'|'secondary'|'ghost'|'danger',
                                   //      size?: 'sm'|'md'|'lg', icon?: IconSpec, hotkey?, title?: string|TextRef,
                                   //      disabled?, silent?, onClick(ev) }
  iconButton(o) → HTMLButtonElement,   // o: { icon: IconSpec, labelKey (required), size?, onClick, disabled? }
  panel(o) → { root, head, body, setTitle(textOrRef) },
                                   // o: { title?, titleKey?, tone?: 'dark'|'cream'|'amber', className?, children?, stripe = true }
  tabs(o) → { root, set(id), get(), setBadge(id, n|null), setDisabled(id, bool) },
                                   // o: { items: [{ id, labelKey, hotkey?, badge?, disabled? }], value, onChange(id) }
  stepper(o) → { root, get(), set(v), setMax(max), setMin(min) },
                                   // o: { value, min, max, step = 1, bigStep = 10, onChange(v), labelKey? }
  slider(o) → { root, get(), set(v) },  // o: { value, min = 0, max = 1, step = 0.05, labelKey, format?(v), onChange(v) }
  toggle(o) → { root, get(), set(b) },  // o: { value, labelKey, onChange(b) }
  select(o) → { root, get(), set(v) },  // o: { value, labelKey, options: [{ value, labelKey }], onChange(v) }
  segmented(o) → { root, get(), set(v) },  // o: { value, labelKey, options: [{ value, labelKey }], onChange(v) }
  bar(o) → { root, set(value, max) },   // o: { value, max, tone?: 'hull'|'shield'|'energy'|'fuel'|'cargo'|'stock'|
                                        //      'amber'|'good'|'bad', labelKey?, showText?, format?(value, max) }
  badge(textOrRef, tone?) → HTMLSpanElement,   // tone: 'info'|'good'|'warn'|'bad'|'amber'|'neutral'
  list(o) → { root, set(items), select(key), selected() },
                                   // o: { items, keyOf(item), render(item, i) → Node, empty?: string|TextRef,
                                   //      selectable?, onSelect?(item), onActivate?(item) }
  grid(o) → { root, set(items), select(key), selected(), columns() },   // same o as list
  modal(o) → Promise<value|null>,  // o: { title?|titleKey, body: Node, actions: [{ labelKey, kind?, value }], dismissible = true }
  confirm(o: { titleKey, message: string|TextRef, okKey = 'startrader.ui.ok', cancelKey = 'startrader.ui.cancel',
               danger? }) → Promise<boolean>,   // an object only; a string argument throws TypeError
  toast(textOrRef, o?: { tone = 'info', ms = 3200, action?: { labelKey, onClick } }) → void,
  tooltip(target, content: string|TextRef|(() => Node)) → void,
  hotkey(label) → HTMLElement,     // <kbd class="stt-hotkey">
  creditsEl(n) → HTMLSpanElement,  // <span class="stt-cr">
  modalOpen() → boolean,
  // from ui-kit-icons.js (glyph-span fallbacks when that file is missing):
  goodsIcon(commodityId, px = 64) → HTMLCanvasElement,
  equipIcon(itemId, px = 64) → HTMLCanvasElement,   // also 'gate_pass', 'paint_job', 'repair_kit'
  emblem(faction: Faction|null, px = 48) → HTMLCanvasElement,
  icon(spec: IconSpec, px) → HTMLCanvasElement
};
IconSpec = { sheet: string, frame: int } | { glyph: string };
Fmt = { num(n, digits = 0), credits(n), creditsShort(n), date(day), days(d), ago(day, today), pct(p),
        signed(n), ly(u), dist(u), pop(m), qty(n) };
TextOpts = { dict: object, fallback: object /* en */, extT?: (key) => string, fmt?: Fmt, depth = 4 };
```

**Rules**

1. **`el`.** It uses only `document.createElement`, `textContent`, `setAttribute`, `dataset` and `style.setProperty`. String children become text nodes. `svg` is not supported.
2. **Listeners.** `Kit.el` and every widget attach listeners with the session signal. Nothing has to be removed by hand.
3. **Buttons.**
   - A button is `<button type="button" class="stt-btn stt-btn--<kind> stt-btn--<size>">`. Defaults: `secondary`, `md`.
   - `hotkey` adds a trailing `.stt-hotkey`.
   - A click plays `sfx.play('click')` unless `silent` is set or `sfx` is null.
   - Disabled buttons set `disabled` and `aria-disabled="true"`.
4. **`iconButton`.** It is a square `.stt-icon-btn` (36 px at md). A missing `labelKey` throws inside `iconButton`.
5. **`panel`.** It is `<section class="stt-panel stt-panel--<tone>">` with `<header class="stt-panel__head"><h2 class="stt-panel__title">` and a `<div class="stt-panel__body">`. With `stripe` the root gets `stt-stripe-top`.
6. **`tabs`.**
   - Markup: `role="tablist"` containing `<button role="tab" class="stt-tab" aria-selected>`.
   - Keys: Left and Right move focus, Home and End jump to the ends, Enter or Space activates.
   - Disabled tabs are focusable but not activatable.
   - Activation plays `sfx.play('tab')`. Badges are `.stt-tab__badge`.
7. **`stepper`.** It is `.stt-stepper`: − and + buttons around `<input type="number" inputmode="numeric">`.
   - Shift or Shift+arrow uses `bigStep`.
   - Values are clamped to `[min, max]` and rounded. Typing commits on `change` or Enter.
   - `onChange` fires only when the value changes.
   - Holding a button repeats after 400 ms, then every 80 ms.
8. **`slider`, `segmented`.** `slider` is a native range input in `.stt-slider` with a `.stt-slider__val` read-out (default format `fmt.pct`). `segmented` is a `role="radiogroup"` of `.stt-seg` buttons with `aria-checked`, and Left and Right move the choice.
9. **`bar`.** It is `.stt-bar[data-tone]` > `.stt-bar__fill`.
   - The fill width is `clamp(value/max, 0, 1) × 100 %`, and `max ≤ 0` gives 0 %.
   - `showText` adds `.stt-bar__text` (default `num(value)/num(max)`).
   - The root has `role="meter"`, `aria-valuenow` and `aria-valuemax`.
10. **`list`, `grid`.** Both are `role="listbox"` with `role="option"` children.
    - Up and Down move by 1 in a list. In a grid, Left and Right move by 1 and Up and Down by `columns()`, which is measured from the `offsetLeft` values of the first row.
    - Enter or a double-click calls `onActivate`. Selection sets `aria-selected` and `.is-selected`.
    - An empty list shows `.stt-empty`.
11. **Modals.**
    - Modals live in `layers.modal`, one at a time, and further calls queue.
    - Focus goes to the first action, and Tab is trapped.
    - Esc and a backdrop click resolve `null` when `dismissible`. A session abort resolves `null`.
    - Focus returns to the element that was focused before.
    - `confirm(o)` is a modal with two actions and resolves `true` only for OK. A `typeof o === 'string'` argument throws `TypeError('kit.confirm takes an options object')`.
12. **Toasts.** They appear in `layers.toast` (`aria-live="polite"`), at most 3 at once, oldest removed first. Hovering pauses the timer.
13. **Tooltip.** It shows 350 ms after `pointerenter` or `focus` and hides on `pointerleave`, `blur` or Esc. There is a single `.stt-tooltip` per kit, placed above the target and flipped below when fewer than 8 px are free above. It sets `aria-describedby`.
14. **Goods and equipment icons** (`ui-kit-icons.js`).
    - Drawing: `ST.art.draw(ctx2d, sheet, frame, 0, 0, px, px, { fit: 'contain' })`. The sheet and frame come from `ST.goods.get(id).icon` or `ST.equipment.get(id).icon`. The three service icons are fixed: `gate_pass` → `equip-7`/3, `paint_job` → `equip-7`/4, `repair_kit` → `equip-7`/5.
    - While `draw` returns false, the fallback is a disc in the category colour (rule 16) with the first two letters of the translated name.
    - Each canvas subscribes once to `ST.art.onChange` (unsubscribed on abort) and redraws.
    - Backing size is `px × min(devicePixelRatio, 2)`.
15. **Emblem.**
    - Drawing: sheet `'emblem-' + (1 + floor(faction.emblem / 6))`, frame `faction.emblem % 6`, with `opts.tint = faction.colors.a`.
    - Fallback: a shield path filled with `colors.a`, outlined with `colors.b`, carrying `faction.short` (up to 3 characters).
    - `null` gives a grey shield.
16. **Category fallback colours.** basics `#c9b27a`, raw `#9b7b5b`, refined `#7d93a8`, manufactured `#d0763a`, luxury `#c45aa0`, hightech `#46b4c8`, restricted `#c8a83a`, illegal `#b8402f`.
17. **`makeText`.**
    - `t(key)` looks up `dict[key]`, then `fallback[key]`, then `extT(key)` (only when the result is a string different from `key`), and finally returns `key`.
    - `fill(key, params)` replaces `{name}` (`[A-Za-z0-9_]+`) with the resolved TextParam. An unknown placeholder stays literal.
    - `text(ref)`: a string goes through `t`, `{ key, params }` goes through `fill`, and anything else gives `''`.
18. **TextParam resolution**, in this order:
    - an object with a string `key` → `text(value)`, recursively. Depth above 4 returns the bare key.
    - a number → `fmt.num(n, Number.isInteger(n) ? 0 : 1)`.
    - a string → verbatim (generated names are never translated).
    - a boolean → `t('startrader.ui.yes' | 'startrader.ui.no')`.
    - `null` or `undefined` → `''`.
    - typed objects:
      - `{cr}` → `credits`, `{day}` → `date`, `{days}` → `days`, `{ly}` → `ly`, `{dist}` → `dist`, `{pct}` → `pct`;
      - `{commodity}` → `t(ST.goods.nameKey(id))`, `{hull}` → `t(ST.hulls.nameKey(id))`, `{item}` → `t(ST.equipment.nameKey(id))`, `{species}` → `t(ST.species.BY_ID[id].nameKey)`;
      - `{list: TextParam[]}` → the items joined with `t('startrader.ui.listSep')`;
      - `{raw: s}` → `s`.
19. **`Fmt`.**
    - **Number format.** `Intl.NumberFormat(locale === 'no' ? 'nb' : locale)` is cached per (locale, digits). Without `Intl`, the fallback groups with `,` every 3 digits and uses `.` as the decimal mark. Negative numbers use U+2212.
    - `credits(n)` → `fill('startrader.fmt.credits', {n})` with `n` rounded.
    - `creditsShort(n)`: at ≥ 1e6 → `fmt.creditsM` with 1 decimal; at ≥ 1e5 → `fmt.creditsK` with 0 decimals; otherwise `credits`.
    - `date(day)` → `fmt.stardate {sd: num(3127 + day, 1)}`.
    - `days(d)` gets 1 decimal below 10, otherwise 0.
    - `ago(day, today)`: a gap below 0.5 gives `fmt.today`, otherwise `fmt.ago {n}` (rounded).
    - `pct(p)` (p is 0..1) → `fmt.pct {n: round(p × 100)}`.
    - `signed(n)` gets a `+` or `−` prefix, and 0 gives `±0`.
    - `ly(u)` uses 1 decimal.
    - `dist(u)`: below 10 000 → `fmt.km {n: round(u)}`, otherwise `fmt.Mm {n: u/1000}` with 1 decimal.
    - `pop(m)` (population = 10^m): m ≥ 9 → `fmt.popBn {n: 10^(m−9)}`, m ≥ 6 → `fmt.popM`, otherwise `fmt.popK`. Values below 10 get 1 decimal.
20. **`maxAffordable`.** It returns the largest integer q in `[0, limit]` with `totalFor(q) ≤ credits`. It uses a binary search with at most `ceil(log2(limit+1)) + 1` calls and returns 0 when `limit ≤ 0`. `totalFor` must be non-decreasing.

**Uses:** `ST.art.draw`, `ST.art.onChange`, `ST.goods.get`, `ST.goods.nameKey`, `ST.equipment.get`, `ST.equipment.nameKey`, `ST.hulls.nameKey`, `ST.species.BY_ID`, `sfx.play` (instance).

---

### ST.flow (flow.js, with flow-space.js)

**Purpose.** `ST.flow` is the state machine of one window session. It owns the current `World` and `Sim`, the screens and overlays, the view, HUD and input instances, autosave, the world clock and the fixed-step main loop. `flow-space.js` (`ST.flowSpace`, internal to F) holds the loop, the view lifecycle, the event fan-out, hyperspace and the death sequence.

**Public API**

```js
ST.flow = {
  create(appCtx: AppCtx) → Flow,
  STATES: ['boot', 'title', 'newgame', 'hub', 'space', 'hyper', 'end'],
  OVERLAYS: ['pause', 'map', 'load', 'save', 'settings', 'help', 'comm', 'status'],
  TRANSITIONS: { [from]: string[] },          // state table below
  OVERLAYS_IN: { [state]: string[] },         // overlay table below
  ACTION_MAP: { [inputAction]: string },      // J action id → flow handler name (rule 13)
  DT: 1 / 60, MAX_FRAME: 0.1, MAX_STEPS: 30, DAYS_PER_SIM_SECOND: 1 / 144, CLOCK_FLUSH_MS: 1000,
  HYPER_SECONDS: 3, HYPER_SECONDS_REDUCED: 1.2, HYPER_GRACE_MS: 2000, DEATH_DELAY: 1.5,
  AUTOSAVE_MIN_GAP_MS: 2000, SETSYSTEM_TIMEOUT_MS: 8000, GATE_DOCK_DIST: 600, GATE_DOCK_SPEED: 120,
  IDLE_INPUT: { thrust: 0, turn: 0, fire: false, fire2: false, aimX: 0, aimY: 0, aim: false },
  stepCount(acc, dtReal, speed) → { steps, acc },                     // pure
  routeEvent(ev, playerId) → string[],      // pure; subset of 'view','sfx','hud','missions','law','flow'
  musicFor(state, overlay, world, sim, dock) → { id, params } | null, // pure (calls ST.musicTracks)
  archetypeFor(world, dock | null) → string,                          // pure; L rule 10 mapping
  deathPlan(res: DeathResult, autoExists: boolean, cause: TextRef) → DeathPlan,   // pure
  settings: { KEY: 'aurago.desktop.startrader.settings.v1', DEFAULTS: Settings, sanitize(raw) → Settings },
  storage(localStorageLike | null) → Storage
};

AppCtx = { root, layers: { stage, hud, screen, overlay, music, modal, toast }, shell /* shell ctx */,
           texts: { t, fill, text }, kit: Kit, fmt: Fmt, locale, settings: Settings, saveSettings(),
           storage: Storage, signal: AbortSignal, isActive(): boolean, reduced(): boolean,
           sfx, music, portraits, onError(err, where) };

Flow = { start(), goto(state, params?) → boolean, state() → FlowState, actions: FlowActions,
         resize(w, h, dpr), setActive(active), musicChanged(musicState), dispose(), debug: FlowDebug };
FlowState = { state, sub /* hub tab id */, overlay /* top overlay */, paused, view: '2d'|'3d'|null,
              world, sim, dirty, errors: string[] };
Settings = { music: 0.7, sfx: 0.8, muted: false, quality: 'auto', view: '3d', reducedMotion: false,
             grain: true, controls: 'keys', lastSlot: 'auto' };     // defaults, shape of Part 0.11
Storage = { get(key) → string|null, set(key, value) → boolean, remove(key) → void };

// C's shapes as F consumes them:
SlotSummary = { slot: 'auto'|'1'|'2'|'3', exists, name, hull, systemName, dockName, credits, day, savedAt, difficulty };
DeathResult = { outcome: 'rescued'|'pod'|'dead'|'gameover', dock, lostCargo, fee };
DeathPlan = { to: 'hub'|'end', removeAuto: boolean, toast: TextRef|null,
              end: { kind: 'gameover', cause: TextRef, canLoad: boolean } | null };

FlowActions = {
  goto(state, params?) → boolean, back(): void,
  newGame({ name, scenario, difficulty, seed }) → Promise<boolean>,
  continueGame() → boolean, loadSlot(slot) → boolean, saveSlot(slot) → boolean, deleteSlot(slot) → Promise<boolean>,
  slots() → SlotSummary[], canSave() → boolean, canLoad() → boolean,
  openOverlay(name, params?) → boolean, overlay(name, params?) → boolean /* alias */, closeOverlay(): void,
  tab(id, params?): void, launch(): void,
  setNav(nav) → Promise<boolean>,        // in space only; a gate nav runs the gate confirm (rule 13)
  course() → Course|null, nextHop() → Hop|null,   // read-through of ST.mapView (H)
  endComm(outcome): void, continueAfterDeath(): void, victory(): void,
  quitToTitle() → Promise<void>, setSetting(key, value): void,
  changed(reason): void, commit(reason): void /* alias of changed */,
  toast(textOrRef, tone?): void, music() → object /* ST.music state() */
};

ScreenCtx = { el, kit, t, fill, text, fmt, world() → World|null, dock() → Dockable|null, sim() → Sim|null,
              actions: FlowActions, screen(name) → Screen /* shared cache */,
              art: ST.art, portraits, shipArt: ST.shipArt, planetArt: ST.planetArt, sfx,
              settings: Settings /* read-only */, setSetting(key, value), onRefresh(fn) → unsubscribe,
              signal, reduced() → boolean, layers: { modal, toast } };
Screen = { root, show(params), hide(), refresh(), dispose(), key?(ev) → boolean, frame?(dtReal), resize?(w, h) };
```

**Presentation contract (binding: J implements View, HUD and Input; K implements View)**

```js
ViewOpts = { host: HTMLElement /* layers.stage; the view appends its canvas here */, settings: () => Settings,
             signal: AbortSignal, reduced: () => boolean, onFallback(reason: string): void, seed: string };
ST.view3d.create(ViewOpts) → View | null;     ST.view2d.create(ViewOpts) → View;
View = {
  kind: '2d' | '3d', canvas: HTMLCanvasElement,
  setSystem({ world, sim }) → Promise<void>,  // builds the scene; rejects on fatal error
  render(frame: RenderFrame) → void,
  resize(w, h, dpr) → void, setQuality(q: 'auto'|'low'|'medium'|'high'|'ultra') → void,
  hyper({ duration /* s */, palette /* GalaxyStub.palette */, mid: () => Promise|void }) → Promise<void>,
      // plays the tunnel; calls mid() once at duration/2; resolves after `duration` and after mid's promise
  camera(cmd: 'zoom_in' | 'zoom_out' | 'reset') → void,
  pick(clientX, clientY) → { kind: 'ent'|'body'|'pod', id } | null,
  project?(x, y) → { x, y, visible } | null, projectEnt?(id) → { x, y, visible } | null,
  stats() → object, dispose() → void
};
RenderFrame = { sim, world, alpha /* 0..1 */, dt /* real s */, now /* performance.now() ms */,
                events: SimEvent[], paused: boolean, view: { state, overlay, hyper: boolean } };

HudOpts = { host /* layers.hud */, el, t, fill, text, settings: () => Settings, lang, fmt, signal };
ST.hud.create(HudOpts) → { root, update(sim, world, frame: RenderFrame), message(textOrRef, { tone?: 'info'|'good'|'warn'|'bad',
                           ttl?: ms }), dispose() };

InputOpts = { isActive: () => boolean, settings: () => Settings, touchHost /* layers.hud */, t, signal };
ST.input.create(InputOpts) → { read() → Input, on(action, fn) → unsubscribe, setMode(mode: 'flight'|'off',
                               { surface?: HTMLCanvasElement|null }), dispose() };
ST.input.ACTIONS: string[];   ST.input.BINDINGS: { [action]: string[] /* KeyboardEvent.code */ };
```

**State table**

| from | allowed targets |
| --- | --- |
| boot | title |
| title | newgame, hub, end |
| newgame | title, hub |
| hub | hub, space, end, title |
| space | hub, hyper, end, title |
| hyper | space |
| end | hub, title |

`title → end` is used only by the hard-mode flight checkpoint (rule 21).

**Overlay table** (`OVERLAYS_IN`; at most 2 stacked)

| state | overlays |
| --- | --- |
| title | load, settings, help |
| newgame | help |
| hub | pause, load, save, settings, help, comm |
| space | pause, map, load, settings, help, comm, status |
| end | load |
| boot, hyper | none |

**Transitions**

| # | transition | trigger | calls, in order |
| --- | --- | --- | --- |
| T1 | boot → title | dictionary settled, module check passed | `screen('title').show({})`; music `title` |
| T2 | title ↔ newgame | `goto` / `back` | `show({})` |
| T3 | newgame → hub | `newGame(o)` | if the auto slot exists: `kit.confirm({ titleKey: 'startrader.slots.replaceAuto', message: 'startrader.slots.replaceAutoText', danger: true })`; `world = ST.world.create({ seed, name, scenario, difficulty })`; `enterHub('market')`; `autosave('newgame')` |
| T4 | title → hub/end | `continueGame` / `loadSlot` | rule 21 |
| T5 | hub → hub | `tab(id)` | `hub.show({ tab: id, params })` |
| T6 | hub → space | `launch()` | on hard `world.flags.inFlight = true`; `autosave('launch')`; `dockId = world.loc.dock`; `ST.world.launch(world)`; `sim = ST.sim.create(world, { from: 'dock', dockId })`; `ST.missions.spawnFor(world, sim)`; `enterSpace()` |
| T7 | space → hub | player `dock` event | `flushClock()`; `r = ST.world.land(world, sim, ev.dockId)`; if `r && r.ok === false`: `hud.message(r.reason, { tone: 'warn' })` and stay; otherwise `leaveSpace()`, `sim = null`, `delete world.flags.inFlight`, `enterHub('market')`, `autosave('dock')` |
| T8 | space + comm overlay | `sim.hail` non-null with no overlay open | `openOverlay('comm', { hail: sim.hail, sim, world })` |
| T9 | close comm | `endComm(outcome)` | with `params.sim`: `ST.simHails.apply(sim, world, outcome)`; `closeOverlay()`; `changed('comm')` |
| T10 | space → hyper | player `jumpout` event | rule 17 |
| T11 | hyper → space | the `view.hyper` promise settles, or a timeout | rule 17 |
| T12 | space → hub/end | player death (rule 18) | after `DEATH_DELAY`: `flushClock()`; `res = ST.world.death(world, sim)`; `plan = deathPlan(res, autoExists, cause)`; apply the plan |
| T13 | end → title / hub | `continueAfterDeath`, `loadSlot('auto')`, `back`, `quitToTitle` | gameover: `canLoad` → `loadSlot('auto')`, otherwise title; victory: `back` → hub |
| T14 | hub → end | `victory()`, or `goto('end', { kind: 'victory' })` from G after `ST.player.buyCharter` succeeds | `screen('end').show({ kind: 'victory', summary: ST.world.summary(world), canLoad: false })`; `autosave('victory')`; music `win` |
| T15 | any → title | `quitToTitle()` | in space: `kit.confirm({ titleKey: 'startrader.flow.quitTitle', message: hard ? 'startrader.flow.quitSpaceHard' : 'startrader.flow.quitSpace', danger: true })`, then `flushClock()`; in hub, when dirty: `autosave('quit')`; `leaveSpace()`; `world = sim = null`; `title.show({})` |

**Rules**

1. **`goto`.**
   - `goto(to, params)` returns false and pushes an error when `to` is not in `TRANSITIONS[from]`.
   - Every transition first closes all overlays, then calls `hide()` on the previous screen, then `show()` on the next.
   - Screens come from `screen(name)`: one cache per session, created with `ST.screens[name].create(screenCtx)`. That cache is shared by the hub, the flow states and the overlays, so the space `status` overlay and the hub `status` tab are the same instance (hub and space are never shown together). `dispose()` disposes every cached screen.
   - The root carries `data-stt-state`, `data-stt-sub`, `data-stt-overlay` and `data-stt-view`.
2. **`enterHub(tab)`.** It runs `input.setMode('off')`, hides the HUD layer, adds `is-hidden` to the stage (the view stays alive and is not rendered), calls `hub.show({ tab })`, and then the music check (rule 11).
3. **`enterSpace()`.**
   - Ensure a view exists (rule 14). Mark the sim as `loading`: it is neither stepped nor rendered.
   - `await view.setSystem({ world, sim })`, limited to `SETSYSTEM_TIMEOUT_MS`. A rejection or a timeout leads to the 2D fallback (rule 14).
   - Create the HUD on first use (`ST.hud.create(HudOpts)`).
   - Show the stage and HUD layers, then call `input.setMode('flight', { surface: view.kind === '2d' ? view.canvas : null })`.
4. **Overlays.**
   - `openOverlay(name, params)` returns false when `name` is not in `OVERLAYS_IN[state]`, when 2 overlays are already open, or when `name` is `save` and `canSave()` is false.
   - Opening any overlay in `space` pauses the sim and calls `input.setMode('off')`. Closing the last one resumes, unless the session is inactive or a modal is open.
   - Overlay parameters:
     - `map` → `screen('map').show({ from: 'space', sim, mode: 'system' })`;
     - `status` → `show({ from: 'space', section: 'ship' })`;
     - `comm` → G's params (T8, or `{ convo, sim: null }` from cantina and admin). A comm with `sim: null` never touches the sim.
   - **`back()`.** If an overlay is open, it closes the top one. Otherwise: newgame → title; end with `kind: 'victory'` → hub (last tab); end `gameover` → title; any other state: no-op.
5. **Saving and loading.**
   - `canSave()` is true only in `hub`, with no modal open and a difficulty other than `hard`.
   - `canLoad()` is false while a hard career is running. A load from space asks `kit.confirm({ titleKey: 'startrader.flow.loadTitle', message: 'startrader.flow.loadInSpace' })` first.
   - Manual slots are `'1'..'3'`; `'auto'` is written only by `autosave`.
   - `saveSlot(slot)`: `flushClock()`, then `ST.save.write(storage, slot, world, { now: Date.now() })`. `r.ok` → `settings.lastSlot = slot`, `dirty = false`, toast `startrader.slots.saved`. Otherwise toast `startrader.flow.saveFailed` (tone bad).
   - `slots()` returns `ST.save.slots(storage)` (the array of 4).
6. **`autosave(reason)`.**
   - It runs only when `world.loc.dock` is set. It is skipped if the previous autosave was less than `AUTOSAVE_MIN_GAP_MS` ago, except for the reasons `newgame`, `launch`, `respawn` and `victory`.
   - It calls `ST.save.write(storage, 'auto', world, { now: Date.now() })`.
   - On failure: toast `startrader.flow.saveFailed` (bad). On success: `dirty = false`, and for `dock` only, toast `startrader.flow.autosaved` (info, 1600 ms).
   - Every reason is pushed to `debug.autosaves` (last 20).
7. **`changed(reason)` / `commit(reason)`.** Sets `dirty = true`, calls `refresh()` on the hub and on the visible tab or overlay screen, and calls every `onRefresh` listener (removed on abort). Screens that change the world through C or D functions call it afterwards.
8. **Main loop** (`flow-space.js`; one `requestAnimationFrame` loop started by `start()`).
   - `dtReal = min((now − last) / 1000, MAX_FRAME)`. The loop does nothing while `!isActive()` (rule 12).
   - In `space`, when not paused and not loading:
     - `{steps, acc} = stepCount(acc, dtReal, sim.speed)`;
     - each step runs `ST.sim.step(sim, world, dying ? IDLE_INPUT : input.read())`;
     - `pendingDays += steps × DT × DAYS_PER_SIM_SECOND`;
     - `events = ST.sim.drain(sim)` and the fan-out (rule 10), then the death check (rule 18) and the hail check (T8).
   - Rendering then builds `frame = { sim, world, alpha: sim.speed === 1 ? acc / DT : 1, dt: dtReal, now, events, paused, view: { state, overlay, hyper: false } }`, then calls `view.render(frame)` and `hud.update(sim, world, frame)`. While paused, the frame has `events: []` and `paused: true`, and rendering continues.
   - In `hyper`, `view.render(frame)` runs with `paused: true`, `events: []` and `view.hyper: true`, using the current `sim` (rule 17).
   - In every state, the visible screen's `frame?(dtReal)` is called, and the music check (rule 11) runs every 0.5 s.
9. **`stepCount` and the world clock.**
   - `acc' = acc + dtReal × speed` and `steps = floor(acc' / DT)`, capped at `MAX_STEPS`. If the cap is hit, the returned `acc` is 0; otherwise it is `acc' − steps × DT`. `sim.speed` is 1 or 4 and is changed only through `ST.sim.setSpeed`.
   - **`flushClock()`** calls `ST.world.advance(world, pendingDays)` when `pendingDays > 0` and resets `pendingDays` to 0. It runs:
     - in the loop, at most once per `CLOCK_FLUSH_MS` of real time;
     - before `ST.world.land`, `jump` and `gateJump`, `ST.world.death`, every save, `quitToTitle` and `debug.step`'s return.
   - `ST.world.advance` is never called per frame. The flow is its only caller during flight (one sim second = 1/144 day).
10. **SimEvent fan-out (`routeEvent`).**
    - **view:** every event goes in `frame.events`.
    - **sfx:** every event goes through `cue = ST.sfx.eventSound(ev, { playerId, x, y })`, where (x, y) is the player position. `cue === null` → nothing; `cue.loop` → `sfx.loop(cue.name, cue.opts)`; otherwise `sfx.play(cue.name, cue.opts)`.
    - **hud:** `hud.message` receives:
      - every `msg` (`ev.text`) and `alarm` (tone warn);
      - `crime` with `ev.id === playerId` → `{ key: 'startrader.flow.crime', params: { faction: name } }` (tone bad);
      - `kill` by the player → `startrader.flow.kill` (tone good);
      - `scoop` by the player → `startrader.flow.scooped {commodity, n}`.
    - **missions:** `ST.missions.onEvent(world, ev)` receives `kill`, `scoop`, `dock`, `jumpin`, `jumpout`, `crime`, `hail`, `explode`, `spawn` and `death`.
    - **law:** every `crime` → `ST.law.crime(world, ev.faction, ev.crime, { witnessed: ev.witnessed, victim: ev.victim })`. The flow is the only caller of `ST.law.crime` for sim crimes.
    - **flow:** `dock`, `jumpout` and `death` with `ev.id === playerId`, and `hail` (backstop for T8).
    - `charge` and `cruise` reach the HUD only through `hud.update`.
11. **Music (`musicFor`, pure; no hysteresis in F).**
    - title and newgame → `{ id: 'title', params: ST.musicTracks.paramsFor('title', 0, 'league') }`.
    - hub → `ST.musicTracks.portSituation(dock)`.
    - space → `ST.musicTracks.flightSituation(sim)`, also while overlays are open.
    - hyper → `'hyper'`.
    - end → `'win'` (victory) or `'loss'` (gameover).
    - Outside the title, params are `ST.musicTracks.paramsFor(world.seed, world.loc.g, archetypeFor(world, dock))`.
    - **`archetypeFor`** (L rule 10): a dock with `clan`, or a system whose owner faction is a clan → `'pirate'`; owned → `faction.archetype`; unowned → `'frontier'`.
    - The flow calls `music.setSituation(id, params)` only when `id` or `params.key` (falling back to the `JSON.stringify(params)` string) changed since the last call. L owns debounce and hold.
    - Every id F can produce is a member of `ST.musicTracks.SITUATIONS`.
12. **Activity.**
    - Per frame, `active = isActive()`, where `isActive = shell.isActive?.() !== false && !document.hidden && windowVisible` (`root.isConnected`; the closest `.vd-window` is not hidden, not `display: none` and not `.vd-space-hidden`). While `document.activeElement` is the music iframe, the window still counts as active.
    - There is no window `blur` handler. `visibilitychange` only triggers the same check right away.
    - Active → inactive: `sfx.suspend()`, `music.suspend()`; in space with no overlay, `openOverlay('pause')`.
    - Inactive → active: `sfx.resume()`, and `music.resume()` unless muted. The sim stays paused until the player picks Resume.
13. **Flight actions** (`input.on`, subscribed once; ids are J's `ST.input.ACTIONS`).

    | action (key) | flow call |
    | --- | --- |
    | `pause` (Esc) | `openOverlay('pause')` |
    | `map` (M) | `openOverlay('map')` |
    | `status` (I) | `openOverlay('status')` |
    | `help` (F1) | `openOverlay('help', { topic: 'controls' })` |
    | `view` (V) | toggle the view (rule 14) |
    | `hail` (H) | `ST.sim.hail(sim, world)` |
    | `dock` (L) | `r = ST.sim.requestDock(sim, world)`; `r && r.ok === false` → `hud.message(r.reason)` |
    | `jump` (J) | jump logic below |
    | `autopilot` (P) | `ST.sim.setAutopilot(sim, !sim.autopilot)` |
    | `cruise` (C) | `ST.sim.toggleCruise(sim)` |
    | `board` (B) | `ST.sim.board(sim, world)` |
    | `target_next` (R) | `ST.sim.cycleTarget(sim, 'hostile')` |
    | `target_nearest` (T) | `ST.sim.cycleTarget(sim, 'nearest')` |
    | `target_cycle` (Tab) | `ST.sim.cycleTarget(sim, 'next')` |
    | `warp` (X) | `ST.sim.massLocked(sim) ? hud.message('startrader.flow.massLocked') : ST.sim.setSpeed(sim, sim.speed === 1 ? 4 : 1)` |
    | `zoom_in`, `zoom_out` | `view.camera('zoom_in' / 'zoom_out')` |

    **Jump logic:**
    - `hop = ST.mapView.nextHop(world)`.
    - If `sim.nav?.kind === 'gate'` or `hop?.kind === 'gate'`, run `gateAction()`.
    - Otherwise `toS = hop?.kind === 'system' ? hop.s : (sim.nav?.kind === 'jump' ? sim.nav.id : null)`. `null` → `hud.message('startrader.flow.noRoute')`. Otherwise `r = ST.sim.requestJump(sim, world, toS)`, and `r && r.ok === false` → `hud.message(r.reason)`.

    **`gateAction()`:**
    1. `gate = ST.routes.gateOf(ST.world.galaxy(world), world.loc.s)`. `null` → `hud.message('startrader.flow.noGate')`.
    2. `fee = world.player.passes.gate ? 0 : ST.routes.gateFee(world.seed, world.loc.g, gate.toG)`. `credits < fee` → `hud.message({ key: 'startrader.flow.noFee', params: { cr: { cr: fee } } })`.
    3. Unless `gateOk === world.loc.s`, ask (the sim is paused while the modal is open) `kit.confirm({ titleKey: 'startrader.flow.gateTitle', message: { key: 'startrader.flow.gateFee', params: { cr: { cr: fee }, galaxy: ST.galaxy.universe(world.seed).galaxies[gate.toG].name } } })`. On OK, set `gateOk = world.loc.s`; on cancel, stop.
    4. If the player is within `GATE_DOCK_DIST` of the gate `SimBody` (`kind === 'gate'`) and slower than `GATE_DOCK_SPEED` → `ST.sim.requestJump(sim, world, null)`. Otherwise `ST.sim.setNav(sim, { kind: 'gate' })`, `ST.sim.setAutopilot(sim, true)` and `hud.message('startrader.flow.toGate')`, and E's autopilot then calls `requestJump(null)` itself.
    - `actions.setNav(nav)` (from the in-space map) sends a gate nav through steps 1–3 before `ST.sim.setNav`.
14. **Views.**
    - `wanted = settings.view`. If `wanted === '3d'` and `!no3d`, the flow calls `ST.view3d.create(viewOpts)`. `null` or a throw sets `no3d = true` (for this session only) and the flow uses `ST.view2d.create(viewOpts)`.
    - A throw from `render`, a rejected `setSystem`, or a call to `onFallback` leads to `view.dispose()`, `no3d = true`, a 2D view, `await view.setSystem({ world, sim })`, `input.setMode('flight', { surface: view.canvas })` and toast `startrader.flow.view2d` (warn), once per session.
    - V switches between 3D and 2D; with `no3d` set it shows that toast instead. V also saves `settings.view`.
    - `settings.quality` changes call `view.setQuality(q)`.
15. **Errors.** Exceptions in `ST.sim.*`, `ST.world.*`, the fan-out or `view`/`hud` calls are caught. The flow pauses, shows toast `startrader.error.sim` (bad), pushes `String(err).slice(0, 200)` to `errors` (at most 20) and logs each distinct message once. The loop keeps running.
16. **Keys** (one `keydown` listener on `root`, bubbling).
    - Ignored: `defaultPrevented`, Ctrl, Alt or Meta, editable targets, `!isActive()`, and `kit.modalOpen()`.
    - Order: top overlay `screen.key(ev)` → current screen `key(ev)` → flow keys.
    - Flow keys: Esc closes the top overlay; in hub with no overlay it opens `pause`; in newgame and end it calls `back()`. F1 opens help. In hub, `1`–`7` select tabs and `L` launches.
    - In `space` with no overlay, the flow handles no keys: `input.js` owns them.
    - **First gesture.** The first `pointerdown` or `keydown` on `root` calls `sfx.unlock()` and `music.unlock()`. A `pointerdown` focuses `root` when the active element is outside it.
17. **Hyperspace (T10/T11).**
    1. Run `input.setMode('off')`, `flushClock()`, `fromS = world.loc.s`, then `ev.gate ? ST.world.gateJump(world, sim) : ST.world.jump(world, sim, ev.toS)`. Both already call `ST.world.enter`, so the flow never calls `enter` after them.
    2. `next = ST.sim.create(world, { from: ev.gate ? 'gate' : 'jump', fromS })`, then `ST.missions.spawnFor(world, next)`, `gateOk = null`, `goto('hyper')`.
    3. `p = view.hyper({ duration: reduced() ? HYPER_SECONDS_REDUCED : HYPER_SECONDS, palette: ST.world.galaxy(world).palette, mid: () => { sim = next; return view.setSystem({ world, sim }); } })`.
    4. T11 runs when `p` settles, or after `duration × 1000 + HYPER_GRACE_MS` ms. If `mid` never ran, the flow sets `sim = next` and awaits `setSystem` itself. Then `goto('space')` and `input.setMode('flight', …)`.
    5. A rejection of `p` runs the fallback of rule 14 and then proceeds.
18. **Death (T12).**
    - Trigger: an event `{ type: 'death', id: playerId, killer, pod }` or `sim.end?.kind === 'death'`, whichever comes first, handled once.
    - Right then: `input.setMode('off')`, `dying = true` (idle input), `k = ev.killer ? ST.sim.ent(sim, ev.killer) : null`, and `cause = k ? { key: 'startrader.flow.cause.killedBy', params: { name: k.name } } : { key: 'startrader.flow.cause.lost', params: {} }`. Stepping and rendering go on for `DEATH_DELAY` sim seconds.
    - Then `flushClock()`, `res = ST.world.death(world, sim)` and `leaveSpace()`.
    - `deathPlan(res, autoExists, cause)`:
      - `rescued` → `{ to: 'hub', removeAuto: false, toast: { key: 'startrader.flow.rescued', params: { cr: { cr: res.fee } } } }`;
      - `pod` → the same with `startrader.flow.podded`;
      - `dead` → `{ to: 'end', removeAuto: false, end: { kind: 'gameover', cause, canLoad: autoExists } }`;
      - `gameover` → `{ to: 'end', removeAuto: true, end: { kind: 'gameover', cause, canLoad: false } }`.
    - Applying the plan:
      - when `removeAuto`: `ST.save.remove(storage, 'auto')`;
      - `hub` → `sim = null`, `delete world.flags.inFlight`, `enterHub('status')`, toast, `autosave('respawn')`, music by port;
      - `end` → `screen('end').show(Object.assign({ summary: ST.world.summary(world) }, plan.end))`, music `loss`.
      - `autoExists` = `slots().find(x => x.slot === 'auto').exists`.
    - **`continueAfterDeath()`:** `canLoad` → `loadSlot('auto')`; otherwise `quitToTitle()`.
19. **Resize.** `resize(w, h, dpr)` sets `stt-w-narrow` (w < 1000), `stt-w-compact` (w < 820) and `stt-h-short` (h < 640), then calls `view.resize(w, h, dpr)` and `resize?(w, h)` on the visible screens.
20. **`dispose()`.** It stops the rAF, then disposes the cached screens, the HUD, the input and the view, in that order. Music and sfx belong to `app.js`.
21. **Loading and the hard checkpoint (T4).**
    - `continueGame()` picks `settings.lastSlot` when that slot exists, otherwise the existing slot with the newest `savedAt`.
    - `loadSlot(slot)`: `r = ST.save.read(storage, slot)`. If `!r || !r.ok`, toast `startrader.slots.corrupt` and stay. Otherwise `world = r.world` and `settings.lastSlot = slot`.
    - If `world.settings.difficulty === 'hard' && world.flags.inFlight === true`, the player closed the window or quit in flight. The flow applies `res = ST.world.death(world, null)` and the death plan with `cause = { key: 'startrader.flow.cause.abandoned', params: {} }`.
    - Otherwise `world.loc.dock` → `enterHub('market')`. A world without a dock cannot occur, because C refuses to write such saves; it would show toast `slots.corrupt`.
    - There is no in-flight resume and no `ST.sim.create` resume mode.

**Uses:**
- `ST.world.create`, `galaxy`, `dock`, `diplo`, `launch`, `land`, `jump`, `gateJump`, `advance`, `death`, `summary`.
- `ST.save.read`, `write`, `remove`, `slots`.
- `ST.sim.create`, `step`, `drain`, `player`, `ent`, `setSpeed`, `massLocked`, `hail`, `requestDock`, `requestJump`, `toggleCruise`, `setAutopilot`, `cycleTarget`, `board`, `setNav`, `spawn`; `ST.simHails.apply`.
- `ST.missions.onEvent`, `spawnFor`; `ST.law.crime`; `ST.diplomacy.ownerKey`; `ST.factions.get`.
- `ST.routes.gateOf`, `gateFee`; `ST.galaxy.universe`.
- `ST.musicTracks.SITUATIONS`, `paramsFor`, `portSituation`, `flightSituation`; `ST.sfx.eventSound`; music and sfx instance methods.
- `ST.view3d.create`, `ST.view2d.create`, `ST.hud.create`, `ST.input.create`, `ST.input.ACTIONS`.
- `ST.mapView.nextHop`, `ST.mapView.course` (H additions).
- `ST.screens.{title,newgame,load,settings,help,pause,hub,market}` (F), `ST.screens.{shipyard,outfitter,cantina,admin,status,comm,end}` (G), `ST.screens.map` (H).
- For debug only: `ST.player.addCredits`, `addCargo`, `addRep`, `ST.ships.fit`, `ST.galaxy.dockables`, `ST.galaxy.parseId`.

---

### ST.app — StarTraderApp (app.js)

**Purpose.** `app.js` is the window lifecycle. It builds the root and its layers, loads settings and the dictionary, creates sfx, music, portraits, kit and flow, wires the shell, and exposes `window.StarTraderApp = { render, dispose, debug }`.

**Public API**

```js
window.StarTraderApp = {
  render(host, windowId, ctx /* { esc, t, api, isActive, lang? } */) → void,
  dispose(windowId) → void,
  debug: {
    session(windowId?) → string | null,
    newGame(opts?: { seed = 'debug-seed', scenario = 'trader', difficulty = 'normal', name = 'Debug' }) → Promise<object>,
    goto(state, params?) → boolean, launch() → boolean, dock(dockId?) → boolean,
    give(spec: { credits?, cargo?: { [commodityId]: qty }, item?: { slot, index, id }, rep?: { [factionKey]: delta },
                 fuel? }) → World | null,
    spawn(spec) → entId | 0, step(n = 1, input?) → SimEvent[], snapshot() → DebugSnapshot,
    setView(kind: '2d'|'3d') → '2d'|'3d'|null, freeze(on) → boolean, sim() → Sim|null, world() → World|null
  }
};
DebugSnapshot = { ready, state, sub, overlay, paused, view, fps, dictKeys, locale, day, credits, loc, hull, cargoUsed,
                  course, autosaves: string[], sim: { tick, ents, shots, pods, alert, speed, cruise, autopilot,
                  hail: Hail|null } | null, music: string /* music.state().state */, errors: string[] };
```

**Rules**

1. **Sessions.** `sessions = new Map()` maps `windowId → { cleanup, flow, root }`. `render` first calls `dispose(windowId)`. Several windows may run at once, each with its own World.
2. **Locale.** `String(ctx.lang || root.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase()`. A code outside the 16 locales becomes `'en'`.
3. **DOM.** `root = <div class="stt-app" tabindex="-1" lang=locale aria-label=t('desktop.app_startrader')>`. Children, in z-order:
   - `.stt-stage` (0), `.stt-hud-layer` (10), `.stt-screen-layer` (20), `.stt-overlay-layer` (30);
   - `.stt-music-host` (35: the slot that WP-L's iframe fills, see stylesheet rule 13);
   - `.stt-modal-layer` (40), `.stt-toast-layer` (50);
   - the boot card `.stt-boot` (logo, `.stt-bar`, status).

   Then `host.replaceChildren(root)`. The root gets `stt-grain` when `settings.grain` is on and `stt-reduced` when reduced motion is on.
4. **AbortController.** One controller per session; its `signal` goes to every listener, fetch, kit and flow.
5. **Dictionary.**
   - Fetch `'/lang/startrader/' + code + '.json?v=' + encodeURIComponent(root.BUILD_VERSION || 'dev')` with `{ signal, credentials: 'same-origin' }`.
   - Rejected: not ok, more than 1 048 576 characters, or not a plain object (non-string values are dropped).
   - A locale other than `en` also fetches `en` as `fallback`. If the locale fails, `dict = en`; if both fail, `dict = {}`.
   - Each request has its own controller, tied to the session signal, with an 8 s timeout.
   - `texts = ST.kit.makeText({ dict, fallback, extT: ctx.t, fmt })`.
6. **Settings.**
   - Read with `storage.get(KEY)`. More than 4096 characters or bad JSON gives the defaults; the result then goes through `sanitize`.
   - `sanitize`: `music` and `sfx` are clamped to 0..1 and rounded to 0.05. Enums fall back to their default. Booleans are true only when `=== true`. `lastSlot` must be one of `auto`, `1`, `2`, `3`. Unknown keys are dropped.
   - `saveSettings()` is debounced by 300 ms and flushed in cleanup.
   - `setSetting` applies each change live:
     - `music` → `music.setVolume(v)`, `sfx` → `sfx.setVolume(v)`;
     - `muted` → `music.setMuted(b)` and `sfx.setMuted(b)`;
     - `quality` → `view.setQuality`, `view` → view switch;
     - `grain` and `reducedMotion` → root classes (views read them through `settings()`).
7. **Storage.** `ST.flow.storage(root.localStorage)` refuses keys that do not start with `'aurago.desktop.startrader.'` (`get` returns null, `set` returns false). `set` catches quota errors and refuses values longer than 1 048 576 characters (returns false). Without `localStorage` it falls back to an in-memory Map.
8. **Boot order.**
   1. Settings.
   2. Module check: `ST.kit.create`, `ST.kit.makeText`, `ST.flow`, `ST.world`, `ST.sim`, `ST.save`, `ST.screens`. If one is missing, `.stt-boot` shows `startrader.error.modules` with a Retry button that calls `render` again.
   3. `ST.art.load(signal).catch(() => null)`, not awaited; exactly one call per session.
   4. `sfx = ST.sfx.create(settings)`.
   5. Await the dictionary.
   6. `music = ST.music.create({ host: layers.music, volume: settings.music, muted: settings.muted, label: t('startrader.music.label'), title: t('startrader.music.title'), onChange: st => flow && flow.musicChanged(st) })`. `src` and `timers` are left at L's defaults.
   7. `portraits = ST.portraits.create({ signal })`.
   8. `kit = ST.kit.create(...)`.
   9. `flow = ST.flow.create(appCtx)`, then `flow.start()` (T1).
   10. Remove the boot card and set `root.dataset.sttReady = '1'`.
9. **Music state.**
   - `flow.musicChanged(st)` sets `root.dataset.sttMusic = st.state`.
   - It toggles `is-open` on `.stt-music-host` exactly while `st.state === 'blocked'`, so the frame's own `#sound` button (L rule 8) is visible and clickable.
   - It refreshes the title and settings screens.
10. **Reduced motion.** On when `settings.reducedMotion`, or `matchMedia('(prefers-reduced-motion: reduce)').matches`, or `document.body.dataset.animations === 'false'`. A media `change` listener toggles `stt-reduced`.
11. **Listeners** (all with the session signal):
    - `ResizeObserver(root)` → a rAF-coalesced `flow.resize(clientWidth, clientHeight, min(devicePixelRatio, 2))`;
    - `document` `visibilitychange` → `flow.setActive(isActive())`;
    - `root` `pointerdown` and `keydown` (capture) → first gesture (flow rule 16).

    There is no window `blur` listener.
12. **Cleanup order.** Every step is wrapped in its own try/catch.
    1. `disposed = true`.
    2. In `hub`, dirty, and not hard → `autosave('close')`.
    3. Flush settings.
    4. `controller.abort()`.
    5. Cancel timers and the rAF.
    6. `ro.disconnect()`.
    7. `flow.dispose()`.
    8. `music.dispose()` (removes the frame).
    9. `sfx.dispose()`.
    10. `portraits.dispose?.()`.
    11. `ST.art.dispose()`, exactly once per session, matching that session's `load` (WP-I ref-counts).
    12. `host.replaceChildren()`.
    13. Repoint `debug.session()` to the most recent remaining session, or null.
13. **Debug API.** Every debug function returns null, false or 0 without a session.
    - `give`, `spawn`, `dock` and `step` set `world.flags.debug = true`.
    - `dock(dockId)`: in space, `flushClock()`, `ST.world.land(world, sim, dockId || firstDockOfSystem)`, then T7.
    - `step(n, input)` freezes the rAF stepping, runs n steps plus fan-out, flushes the clock, returns the drained events and restores the previous freeze state.
    - `snapshot().fps` is the mean over the last 60 frames.

**Uses:** `ST.art.load`, `ST.art.dispose`, `ST.sfx.create`, `ST.music.create`, `ST.portraits.create`, `ST.kit.create`, `ST.kit.makeText`, `ST.kit.format.create`, `ST.flow.create`, `ST.flow.storage`, `ST.flow.settings`, `ST.world.summary`, `ST.world.land`, `ST.galaxy.dockables`, `ST.galaxy.parseId`, `ST.sim.step`, `ST.sim.drain`, `ST.sim.spawn`, `ST.player.addCredits`, `ST.player.addCargo`, `ST.player.addRep`, `ST.ships.fit`.

---

### ST.screens.title / newgame (screens-title.js) and load / settings / help / pause (screens-menus.js)

**Purpose.** The menu screens: title, new career, slot list (load and save), settings, help and pause. Title and newgame are full-bleed `.stt-screen` roots in the screen layer; the others are `.stt-overlay` roots.

**Public API**

```js
ST.screens.title.create(ctx) → Screen;     // show({})
ST.screens.newgame.create(ctx) → Screen;   // show({})
ST.screens.load.create(ctx) → Screen;      // show({ mode: 'load' | 'save' })
ST.screens.settings.create(ctx) → Screen;  // show({})
ST.screens.help.create(ctx) → Screen;      // show({ topic?: 'controls'|'trading'|'flight'|'law'|'careers' })
ST.screens.pause.create(ctx) → Screen;     // show({})
ST.screens.newgame.SCENARIOS = ['trader', 'smuggler', 'hunter', 'pirate'];
ST.screens.newgame.FALLBACK_HULLS = { trader: 'sparrow', smuggler: 'drifter', hunter: 'wasp', pirate: 'corsair' };
ST.screens.newgame.diceSeed(entropy: string) → string;                          // pure
ST.screens.newgame.validate({ name, seed }) → { name, seed, errors: string[] }; // pure
ST.screens.help.keyLabel(code: string) → string;   // pure: 'KeyW' → 'W', 'ArrowUp' → '↑', 'Space' → t-key
```

**Wireframes**

```text
TITLE (key art 'key-title' full-bleed)        NEW CAREER
┌──────────────────────────────────────┐     ┌ NEW CAREER ═══════════════════════ [✕] ┐
│        [ logo 'logo' 520px ]         │     │ Captain name [________________]          │
│     ═══ amber/orange/red stripe ═══  │     │ ┌TRADER─┐┌SMUGGLER┐┌HUNTER─┐┌PIRATE─┐   │
│  ▶ CONTINUE (Vela Run · Orvo II ·    │     │ │sprite ││sprite  ││sprite ││sprite │   │
│              SD 3,141.5)             │     │ │name   ││name    ││name   ││name   │   │
│    NEW CAREER                        │     │ │desc   ││desc    ││desc   ││desc   │   │
│    LOAD                              │     │ │perk   ││perk    ││perk   ││perk   │   │
│    SETTINGS                          │     │ └───────┘└────────┘└───────┘└───────┘   │
│    HELP                              │     │ Difficulty ( Easy | ●Normal | Hard )     │
│ [♪ Music blocked: press ▶ in the box]│     │ Seed [amber-vosk-teru] [🎲] Galaxy: …    │
│                      v1 · build 1234 │     │                   [Back]  [▶ BEGIN]      │
└──────────────────────────────────────┘     └──────────────────────────────────────────┘
LOAD / SAVE (overlay)                          SETTINGS (overlay)
┌ LOAD GAME ═════════════════════ [✕] ┐      ┌ SETTINGS ═══════════════════════ [✕] ┐
│ AUTO Vela Run · Mule · Orvo II ·     │      │ Music  [─────●──] 70 %   Mute all [ ]│
│      12,480 cr · SD 3,141.5 [Load]   │      │ Effects[───────●] 80 %               │
│ 1    — empty —                       │      │ View (3D|2D)   Quality [Auto ▾]      │
│ 2    Old Career · … [Load] [Delete]  │      │ Reduced motion [ ]  Film grain [x]   │
│ 3    — empty —                       │      │ Controls (Keyboard|Mouse aim)        │
└──────────────────────────────────────┘      │ Music: playing                       │
HELP: tabs Controls/Trading/Flight/Law/Careers └──────────────────────────────────────┘
PAUSE: Resume / Save game / Load game / Settings / Help / Quit to title (360 px, centred)
```

**Rules**

1. **Title.**
   - Continue is shown when `actions.slots()` has any `exists`. Its sub-line is `name · (dockName || systemName) · fmt.date(day)` of the slot that `continueGame` would pick (flow rule 21).
   - Up and Down move focus, Enter activates, and the first button is focused on show.
   - The music chip `startrader.title.musicBlocked` is visible while `actions.music().state === 'blocked'`. Clicking it calls `music.unlock()` and focuses the frame slot. The slot itself is visible in the corner (stylesheet rule 13).
2. **New career.**
   - **Name:** 1–24 characters after trim, with control characters removed. Empty gives `t('startrader.newgame.defaultName')`.
   - **Seed:** trimmed, 1–40 characters from `[A-Za-z0-9 _-]`. Empty gives a new `diceSeed`.
   - **`diceSeed(entropy)`:** `rng = ST.rng.stream(entropy, 'seed-dice')`, then three `ST.names.system(rng)` results, lowercased, reduced to `[a-z]`, each cut to 8 characters, joined with `-`. The entropy is `Date.now() + ':' + Math.random()`.
   - **Galaxy preview:** `ST.galaxy.universe(seed).galaxies[0].name`, refreshed 250 ms after the last keystroke.
   - **Scenario cards:** `.stt-card` with `role="radio"` inside a `role="radiogroup"`.
     - The hull is `ST.player.SCENARIOS?.[id]?.hull ?? FALLBACK_HULLS[id]`.
     - The card draws `ST.shipArt.draw(ctx2d, hull, 'side', null, cx, cy, { width: 180 })` and shows the hull name.
     - It shows C's `startrader.scenario.<id>.name` and `.desc`, and F's `startrader.scenario.<id>.perk`.
     - The credits line is `fmt.credits(SCENARIOS[id].credits)` when C publishes it.
   - **Difficulty:** `kit.segmented` with `startrader.difficulty.<id>.desc`.
   - **Begin** calls `actions.newGame(...)` and is disabled while there are errors.
3. **Load/save.**
   - Rows: the `actions.slots()` array, iterated by `.slot`.
   - A filled row shows `name`, `t(ST.hulls.nameKey(hull))`, `dockName || systemName`, `fmt.credits(credits)`, `fmt.date(day)` and `savedAt` (`new Date(savedAt).toLocaleString(locale)`, date and minutes; omitted when null).
   - Load calls `loadSlot`. Save calls `saveSlot`, after confirming an occupied slot (`slots.overwrite`). Delete calls `deleteSlot`, which always confirms with the danger style.
   - In save mode the auto row has no button.
4. **Settings.**
   - Every control calls `ctx.setSetting` immediately. Sliders step by 0.05. Quality options: `auto`, `low`, `medium`, `high`, `ultra`.
   - The music line shows `startrader.settings.musicState.<state>` for each id in `ST.music.STATES`; an unknown id shows `musicState.idle`.
   - While the state is `blocked`, the line adds the hint `startrader.settings.musicUnlock`.
5. **Help.**
   - The keys table comes from `ST.input.BINDINGS`, one row per action in `ST.input.ACTIONS` order: label `startrader.help.key.<action>`, keys `keyLabel(code)` joined with ` / `.
   - Without `BINDINGS` it uses the static design table: W/↑ thrust, S/↓ brake, A/D turn, Space fire, F secondary, R/T/Tab targets, H hail, L dock, J jump, P autopilot, C cruise, X warp, M map, I status, V view, B board, F1 help, Esc pause.
   - Topic bodies are 3–6 paragraphs each (`startrader.help.<topic>.p<n>`).
6. **Pause.** Save shows only when `canSave()`, Load only when `canLoad()`. Quit calls `quitToTitle()`; Resume and Esc call `closeOverlay()`. In the hub, pause stops nothing.
7. **Dialog semantics.** Overlays set `role="dialog"` and `aria-modal="true"` and focus their first control on show.

**Uses:** `ST.world.summary` (none; title reads slot summaries), `ST.shipArt.draw`, `ST.hulls.nameKey`, `ST.galaxy.universe`, `ST.names.system`, `ST.rng.stream`, `ST.art.url`, `ST.art.onChange`, `ST.player.SCENARIOS` (C addition, optional), `ST.input.ACTIONS`, `ST.input.BINDINGS`, `ST.music.STATES` (L addition), music `state`/`unlock` through `ctx.actions.music()` and the app's music instance.

---

### ST.screens.hub (screens-hub.js)

**Purpose.** The dock frame: spaceport backdrop, world header, tab bar and footer with Launch. It hosts the tab screens (F `market`; G `shipyard`, `outfitter`, `cantina`, `admin`, `status`; H `map`).

**Public API**

```js
ST.screens.hub.create(ctx) → Screen;   // show({ tab?: TabId, params? }), refresh(), key(ev), resize(w, h)
ST.screens.hub.TABS = ['market', 'shipyard', 'outfitter', 'cantina', 'admin', 'map', 'status'];
ST.screens.hub.available(dock) → { [TabId]: boolean };   // pure
ST.screens.hub.securityDots(security: 0..5) → boolean[5]; // pure
```

**Wireframe**

```text
┌───────────────────────────────────────────────────────────────────────┐
│ backdrop <img> ST.art.url('port-' + dock.kind), cover, gradient scrim  │
│ ┌──────┐ ORVO II                         [emblem 48] Kessari League    │
│ │thumb │ City · Tech 7 · Corporate · Industrial · 2.4 bn · ●●●○○       │
│ └──────┘ Orvo · Thessa Reach · SD 3,141.5               [Clean] [+34]  │
│ ══════════ stripe band 6 px ══════════════════════════════════════════ │
│ [1 Market][2 Shipyard][3 Outfitter][4 Cantina][5 Admin][6 Map][7 Ship] │
│ ┌───────────────────────── .stt-hub__content ─────────────────────────┐│
│ └─────────────────────────────────────────────────────────────────────┘│
│ ¤ 12,480 cr │ Cargo ▓▓▓▓░░ 18/28 │ Fuel ▓▓▓░ 4.5/8 │ news… │[LAUNCH ▶]│
└───────────────────────────────────────────────────────────────────────┘
```

**Rules**

1. **Data.**
   - `dock = ST.world.dock(world)` and `body = ST.galaxy.body(world.seed, dock.id)`.
   - `ownerKey = dock.clan || ST.diplomacy.ownerKey(world.seed, ST.world.diplo(world), world.loc.s)`, and `faction = ownerKey ? ST.factions.get(world.seed, ownerKey) : null`.
   - `security = ST.diplomacy.security(world.seed, diplo, s)`.
2. **Header.**
   - Thumb: `ST.planetArt.thumb(body, 96)`, or 56 px under `stt-w-compact`.
   - Name: `.stt-h1` (display 34 px, uppercase).
   - Stats line: B's `startrader.body.<kind>`, `startrader.hub.tech {n}`, B's `startrader.gov.<g>`, B's `startrader.econ.<e>`, `fmt.pop(dock.pop)`, then five dots from `securityDots` with `aria-label` = B's `startrader.security.<n>`.
   - Second line: system name, galaxy name, `fmt.date(world.day)`.
   - Faction: `kit.emblem(faction, 48)` and the name, or `startrader.hub.unclaimed`.
   - Law badge: `st = ST.law.status(world, ownerKey)` → `kit.badge(t('startrader.law.status.' + st), { clean: 'good', offender: 'warn', wanted: 'bad', fugitive: 'bad' }[st])`.
   - Reputation badge: `fmt.signed(ST.player.rep(world, ownerKey))`.
3. **Backdrop.** `<img class="stt-backdrop__img" alt="" decoding="async" src=ST.art.url('port-' + dock.kind)>`. While `url` returns null, the hub retries on `ST.art.onChange`. The CSS fallback comes from `.stt-backdrop[data-kind]` (13 kinds).
4. **Tabs (`available`).**
   - market, map and status are always available; shipyard needs `services.shipyard > 0`, outfitter `services.outfitter > 0`, cantina `!!services.cantina`, admin `!!services.admin`.
   - Unavailable tabs stay visible but disabled, with the tooltip `startrader.hub.closed`. Hotkeys 1–7 follow the `TABS` order.
   - The tab shown is `params.tab`, else this session's last tab, else `market`; a disabled tab falls back to `market`.
5. **Tab screens.**
   - Each comes from `ctx.screen(tab)`. Switching calls `prev.hide()`, moves `next.root` into `.stt-hub__content`, then `next.show(params)`.
   - Show parameters: map gets `{ from: 'hub', sim: null, mode: 'galaxy' }`; status gets `{ from: 'hub', section: params?.section ?? 'ship' }`; the others get `params || {}`.
   - `refresh()` re-renders the header and footer and refreshes the active tab. `key(ev)` forwards to the active tab first.
6. **Footer.**
   - `kit.creditsEl(world.player.credits)`.
   - Cargo bar: `ST.ships.cargoUsed(world.player)` against `ST.ships.stats(world.player.ship).cargo`.
   - Fuel bar: `ship.fuel` against `stats.fuel`.
   - Ticker: `text(world.news[0]?.text)`. A click calls `actions.tab('status', { section: 'news' })`.
   - Launch: `kit.button({ kind: 'primary', size: 'lg', labelKey: 'startrader.hub.launch', hotkey: 'L' })` → `actions.launch()`.
   - When the in-memory course has a next hop (`actions.nextHop()`), the footer shows `startrader.hub.nextHop {system}` (or `hub.nextGate {galaxy}`).
7. **Layout.** Header 132 px (88 px under `stt-h-short`), tab bar 44 px, footer 56 px; the content fills the rest and scrolls (`.stt-scroll`). Under `stt-w-compact`, tab labels become `startrader.hub.tabShort.<id>` and the footer wraps onto 2 rows.

**Uses:** `ST.world.dock`, `ST.world.diplo`, `ST.galaxy.body`, `ST.galaxy.system`, `ST.diplomacy.ownerKey`, `ST.diplomacy.security`, `ST.factions.get`, `ST.law.status`, `ST.player.rep`, `ST.ships.stats`, `ST.ships.cargoUsed`, `ST.planetArt.thumb`, `ST.art.url`, `ST.art.onChange`, G and H screens through `ctx.screen`.

---

### ST.screens.market (screens-market.js)

**Purpose.** The commodity market of the current dock: the merchant card with moods and speech, a grid of goods cards, a trade bar for the selected commodity, a fuel strip and, on black-market worlds, the back room. It codes against C's published shapes.

**Public API**

```js
ST.screens.market.create(ctx) → Screen;   // show({ commodity?, room?: 'front'|'back' }), refresh(), key(ev), resize()
ST.screens.market.roomOf(legality: { state, canBuy, canSell, black }) → 'front' | 'back' | 'none';   // pure
ST.screens.market.rowsFor(world, dock, room, filter) → MarketRow[];   // pure
ST.screens.market.portraitMood(baseMood, event, msSinceEvent, talking) → 0|1|2|3;   // pure
ST.screens.market.supplyDir(stock, s0, trend?) → 'up' | 'down' | 'flat';   // pure
ST.screens.market.SITUATIONS = ['greet', 'greet_cold', 'buy_ok', 'sell_ok', 'haggle_better', 'haggle_same',
  'haggle_insult', 'no_credits', 'no_space', 'no_stock', 'illegal', 'black_market', 'hot_goods'];
MarketRow = { id, cat, buy, sell, stock, eq /* = s0 */, dir: 'up'|'down'|'flat', legality, room,
              qty, cost, hot, specialty: Specialty | null };
```

**Wireframe**

```text
┌ merchant 264px ──┬ [All][Basics][Raw][Refined][Manuf.][Luxury][High tech][Restricted] [◆ Back room] ┐
│ portrait 240×300 │ ┌[icon 72]  ▲┐┌──────────┐┌──────────┐ (grid, scrolls)                          │
│ OSSK VARRIMAL    │ │Grain       ││          ││          │                                          │
│ Saurid · shrewd  │ │B 42 · S 39 ││          ││          │                                          │
│ ╭ "Grain? …" ──╮ │ │stock ▓▓▓░░ ││          ││          │                                          │
│ ╰──────────────╯ │ │hold 12 @35 +48│        ││          │                                          │
├──────────────────┴──────────────────────────────────────────────────────────────────────────────┤
│ [icon] GRAIN  Buy 42 · Sell 39 · Hold 12 @ 35 · Best sell 61 at Vor II (3 days ago)            │
│ [−][ 10 ][+] [Max] [All]  Total 420 cr        [BUY B] [SELL S] [Haggle H]                      │
│ Cargo ▓▓▓▓▓░░ 18/28        Fuel 4.5/8.0 · 12 cr/unit [Fill up]                                 │
└────────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Rules**

1. **On show.**
   - `ST.economy.remember(world, dock)` runs once per `show`, and `npc = ST.npc.merchant(world.seed, dock)`.
   - The greeting is `say('greet_cold')` when `ST.law.status(world, ownerKey)` is `wanted` or `fugitive`, or when `ST.npc.mood(world, dock.id) ≤ −0.4`. Otherwise it is `say('greet')`.
2. **Rooms (`roomOf`).** `black` → `'back'`; `canBuy || canSell` → `'front'`; otherwise `'none'`.
3. **Rows (`rowsFor`).**
   - Source: `m = ST.economy.market(world, dock)`; ids come from `m.order` (falling back to `ST.goods.LIST` order); `g = m.goods[id]`; `legality = ST.economy.legality(world, dock, id)`.
   - Each row: `buy = g.buy`, `sell = g.sell`, `stock = g.stock`, `eq = g.s0`, `dir = supplyDir(g.stock, g.s0, g.trend)`, plus cargo from `world.player.cargo[id]`.
   - A row is kept when its room equals the current room, or when `qty > 0` (shown with Sell disabled if its room is `'none'`).
   - `filter` is `'all'` or a category.
4. **`supplyDir`.** A numeric `trend` uses its sign (> 0 → `up`, < 0 → `down`). Otherwise the stock ratio decides: `stock < 0.8 × s0` → `up` (scarce, price up), `stock > 1.2 × s0` → `down`, else `flat`.
5. **Back room.**
   - The toggle shows only with `dock.services.blackMarket`.
   - Entering it plays `say('black_market')` and adds `stt-market--back` (red-amber tint, checker accent).
6. **Goods card.** `<button class="stt-card stt-good" role="option">`, 132 px tall and at least 196 px wide, containing:
   - `kit.goodsIcon(id, 72)` and `t(ST.goods.nameKey(id))`;
   - the specialty `localName` as a sub-title;
   - the arrow `.stt-trend[data-dir]`;
   - Buy and Sell prices in mono;
   - the stock bar `kit.bar({ tone: 'stock', value: stock, max: max(1, 2 × eq) })` with `data-level="low"` when `stock < 0.5 × eq` and `"high"` when `> 1.5 × eq`;
   - when `qty > 0`: `market.hold {qty, avg}` with `avg = round(cost / qty)` and the hint `fmt.signed((sell − avg) × qty)` (tone good when ≥ 0, else bad);
   - a badge `t('startrader.legal.' + legality.state)` when the state is not `legal` (amber, or bad for `illegal`/`embargo`), plus `market.hot` (bad) when `hot > 0`.
7. **Best-known hint.**
   - Shown only when `world.player.ship.fit.utility` includes `'trade_computer'`.
   - `b = (ST.economy.bestKnown(world, id, 'sell') || [])[0] || null`, and `place = ST.galaxy.dock(world.seed, b.dockId)?.name`.
   - The trade bar shows `startrader.market.bestSell {cr: {cr: b.price}, place, ago: fmt.ago(b.day, world.day)}`. The card shows ◆ when `b.price ≥ buy × 1.25`. With no entry, nothing is shown.
8. **Quantities.**
   - `canBuy = legality.canBuy && row.room === room`, and `maxBuy = canBuy ? ST.kit.maxAffordable(q => ST.economy.quote(world, dock, id, q, 'buy').total, min(stock, ST.ships.cargoFree(world.player)), credits) : 0`.
   - `maxSell = legality.canSell && row.room === room ? ST.player.cargoQty(world, id) : 0`.
   - The stepper range is `[1, max(maxBuy, maxSell, 1)]`, default 1. Max sets the quantity to `maxBuy`, All to `maxSell`.
   - Total: `quote(…, qty, side).total`; the side is `buy` unless only selling is possible.
9. **Buy and sell.** `r = ST.economy.trade(world, dock, id, qty, side)`.
   - On success (`r.ok`): `sfx.play(side === 'buy' ? 'buy' : 'sell')`, then `say(side === 'sell' && hotBefore > 0 ? 'hot_goods' : side + '_ok')`, mood event `deal`, `actions.commit('trade')`.
   - On failure: `sfx.play('error')`, a speech line when `r.reason` is one of `no_credits`, `no_space`, `no_stock` or `illegal` (`say(r.reason)`), mood event `fail`, and toast `t('startrader.reason.' + r.reason)` (warn).
   - Buy is disabled at `maxBuy === 0`, Sell at `maxSell === 0`.
10. **Haggle.**
    - Enabled while `world.merchants[dock.id]?.haggled?.[id] === undefined` (C resets the record on docking).
    - `h = ST.economy.haggle(world, dock, id)`, then `say('haggle_' + h.outcome)` for the outcomes `better`, `same` and `insult`.
    - Mood events: `win`, `none` or `insult`. Sound: `better` → `sell`, `same` → `click`, `insult` → `error`.
    - Then `actions.commit('haggle')`.
11. **Speech.**
    - `say(situation, params)` sets the bubble to `text(ST.npc.line(npc, situation, params))`, cut to 220 characters.
    - The typewriter runs at 45 characters per second, and a click completes it. Reduced motion shows the text at once and talks for 1.2 s.
    - The bubble has `aria-live="polite"`.
    - Every situation used is in `SITUATIONS`, and each must be one of C's `ST.npc.SITUATIONS`.
12. **Portrait.**
    - A canvas of 240×300 (168×210 under `stt-w-narrow`; under `stt-w-compact`, a 64 px bust), drawn with `portraits.draw(ctx2d, npc.char, mood, x, y, h)`.
    - `portraitMood(base, event, ms, talking)`: 1 while talking. Otherwise, within 2 500 ms of an event: `deal` or `win` → 2, `fail` or `insult` → 3, `none` → 0. Otherwise from `base`: ≥ 0.4 → 2, ≤ −0.4 → 3, else 0.
    - Below the portrait: the name, `t(ST.species.BY_ID[npc.species].nameKey)` and A's `startrader.temper.<npc.temper>`.
13. **Fuel.**
    - `price = ST.economy.fuelPrice(world, dock)`. Fill up calls `r = ST.player.refuel(world, dock, stats.fuel − ship.fuel)`.
    - `r.units > 0` → toast `market.refuelled {n: r.units, cr: {cr: r.paid}}`, then `commit('fuel')`. Otherwise toast `t('startrader.reason.' + (r.reason || 'no_credits'))`.
    - The button is disabled when the tank is full or credits < price.
14. **Keys.** Arrows move the grid selection. `+` and `-` change the quantity by 1 (with Shift, by 10). `B` buys, `S` sells, `H` haggles, `X` sets max, `A` sets all, `R` toggles the back room. Digits are not consumed.
15. **Rendering.**
    - Cards are created once per (dock, room, filter) and updated in place by `refresh()`; icon canvases are reused.
    - `maxBuy` is recomputed only for the selected row.
    - Grid: `repeat(auto-fill, minmax(196px, 1fr))`, gap 10 px.

**Uses:** `ST.economy.market`, `quote`, `trade`, `haggle`, `legality`, `remember`, `bestKnown`, `fuelPrice`; `ST.npc.merchant`, `line`, `mood`, `ST.npc.SITUATIONS` (C addition); `ST.player.cargoQty`, `refuel`; `ST.ships.stats`, `cargoFree`, `cargoUsed`; `ST.goods.LIST`, `get`, `nameKey`, `CATEGORIES`; `ST.species.BY_ID`; `ST.law.status`; `ST.diplomacy.ownerKey`; `ST.galaxy.dock`; `portraits.draw` (instance).

---

### Stylesheet (ui/css/desktop-app-startrader.css)

**Purpose.** The game's own 1970s airbrush theme: fonts, palette, layers, the shared widget classes, and the title, menu, hub and market layouts. It does not depend on the desktop theme (it is exempt from desktop materials, request to M).

**Rules**

1. **Fonts.** The sheet has its only `@font-face` rules: `'StarTrader Display'` → `url('/fonts/BarlowCondensed-SemiBold.ttf')` at weight 600, and `'StarTrader Mono'` → `url('/fonts/ShareTechMono-Regular.ttf')` at weight 400. Both use `font-display: swap`. Licence comments name `/fonts/BarlowCondensed-LICENSE.txt` and `/fonts/ShareTechMono-LICENSE.txt`. Headings use weight 600 and never a synthetic bold.
2. **Custom properties.** These are defined on `.stt-app` only:

   | property | value | property | value |
   | --- | --- | --- | --- |
   | `--stt-space-0` | `#060a18` | `--stt-amber` | `#f2a93b` |
   | `--stt-space-1` | `#0c1430` | `--stt-amber-hi` | `#ffc861` |
   | `--stt-space-2` | `#15214a` | `--stt-orange` | `#e0662d` |
   | `--stt-space-3` | `#22346a` | `--stt-red` | `#c23c2c` |
   | `--stt-ink` | `#f3e7c9` | `--stt-teal` | `#3fb6a8` |
   | `--stt-ink-dim` | `#b6a888` | `--stt-sky` | `#5fa8e8` |
   | `--stt-ink-dark` | `#1b1626` | `--stt-good` | `#7cc46a` |
   | `--stt-cream` | `#efe2c2` | `--stt-bad` | `#e05a43` |
   | `--stt-cream-2` | `#d8c69c` | `--stt-warn` | `#f2c14e` |
   | `--stt-line` | `rgba(239,226,194,.16)` | `--stt-shadow` | `0 10px 28px rgba(0,0,0,.5)` |
   | `--stt-radius` | `6px` | `--stt-radius-lg` | `12px` |

   - `--stt-font-display: 'StarTrader Display', 'Barlow Condensed', var(--vd-font-ui, 'Geist'), system-ui, sans-serif`.
   - `--stt-font-mono: 'StarTrader Mono', 'Geist Mono', ui-monospace, Consolas, monospace`.
   - `--stt-font-ui: var(--vd-font-ui, 'Geist', system-ui, sans-serif)`.
   - `--stt-stripe: linear-gradient(180deg, var(--stt-amber) 0 33.3%, var(--stt-orange) 33.3% 66.6%, var(--stt-red) 66.6%)`.
   - `--stt-checker`: a 16 px cream/ink-dark conic checker.
   - `--stt-glow: 0 0 0 1px rgba(255,200,97,.35), 0 0 18px rgba(242,169,59,.25)`.
   - `.stt-app:is(:lang(el), :lang(hi), :lang(ja), :lang(zh))` sets the display and mono fonts to `var(--stt-font-ui)`, because the two fonts lack these scripts.
3. **Base and layers.**
   - `.stt-app`: `position: relative; width: 100%; height: 100%; overflow: hidden`, a radial space gradient, `color: var(--stt-ink)`, `font: 14px/1.4 var(--stt-font-ui)` and `user-select: none`.
   - Layers are absolute with `inset: 0` and the z-indices of app rule 3. The stage and the HUD layer have `pointer-events: none` except where J sets them.
   - `.stt-num` and `.stt-cr` use mono with tabular numerals.
   - Headings: `.stt-h1` 34 px, `.stt-h2` 22 px, `.stt-label` 12 px uppercase with letter-spacing .08em; all display font, weight 600.
4. **Film grain.** `.stt-app.stt-grain::after` uses z 60, `pointer-events: none`, `opacity: .07` and `mix-blend-mode: overlay`. It is made from two offset `repeating-conic-gradient`s (3 px and 5 px) with no `url()`, and it is hidden under `.stt-reduced`.
5. **Panel.**
   - `.stt-panel`: a navy gradient `rgba(21,33,74,.94)` → `rgba(12,20,48,.96)`, a 1 px line border, radius 10 px, `--stt-shadow`.
   - `.stt-stripe-top::before` is a 6 px stripe band.
   - Tones: `--cream` (cream background, dark ink) and `--amber` (amber→orange gradient).
   - Parts: `__head` 40 px, `__title` display 18 px uppercase, `__body` padded 14 px.
6. **Buttons.**
   - `.stt-btn` heights are 28/36/48 px (sm/md/lg), with display font at 15/16/20 px, uppercase, letter-spacing .06em.
   - Bevel: `inset 0 1px 0 rgba(255,255,255,.18), inset 0 -2px 0 rgba(0,0,0,.35)`.
   - Kinds: `--primary` is an amber-hi→orange gradient with dark ink; `--secondary` is space-2 with a space-3 border; `--ghost` is transparent; `--danger` is a red gradient.
   - `:disabled` gets `opacity: .45`. `:focus-visible` on every interactive class is `outline: 2px solid var(--stt-amber-hi); outline-offset: 2px`.
7. **Card.**
   - `.stt-card`: a space-2 gradient, 1 px line border, radius 8 px, padding 10 px, left-aligned.
   - Selected states (`.is-selected`, `[aria-selected="true"]`, `[aria-checked="true"]`) get a 2 px amber border and `--stt-glow`.
   - Parts: `__media`, `__title` (display 17 px), `__meta` (12 px dim), `__body`, `__foot`.
   - The hover lift (−2 px) happens only inside the motion gate.
8. **Widgets.**
   - `.stt-tabs` and `.stt-tab`: the selected tab has a 3 px amber underline.
   - `.stt-seg` is the segmented control.
   - `.stt-bar` is 8 px tall (`--lg` 12 px). Tones: hull orange, shield teal, energy sky, fuel amber, cargo cream-2, stock amber. `[data-level="low"]` is red, `"high"` is good.
   - `.stt-badge` is a 20 px pill in mono 11 px.
   - `.stt-modal`: backdrop `rgba(6,10,24,.72)`, and `__box` at most 560 px wide.
   - `.stt-toast`: 240–420 px wide, bottom-right, 12 px from the edge.
   - `.stt-tooltip`: cream, at most 280 px wide.
   - `.stt-hotkey`: an 18 px key cap.
   - `.stt-scroll`: `scrollbar-color: var(--stt-amber) transparent`.
   - `.stt-grid`: `repeat(auto-fill, minmax(196px, 1fr))` with a 10 px gap.
   - `.stt-kv` is a two-column grid. `.stt-bubble` is a cream bubble with a tail.
   - `.stt-trend[data-dir]` is a 10 px triangle.
   - `.stt-backdrop`: a scrim `linear-gradient(180deg, rgba(6,10,24,.15), rgba(6,10,24,.85) 70%)`, with one `[data-kind]` fallback per 13 kinds.
   - Also: `.stt-empty`, `.stt-sep`, `.stt-stripe`, `.stt-checker`.
9. **Motion.** Every `transition` and `animation` sits inside `@media (prefers-reduced-motion: no-preference) { .stt-app:not(.stt-reduced) … }`. Allowed: hover 120 ms, toast slide-in 180 ms, modal fade 140 ms, the title stripe shimmer (8 s loop), the tab underline 160 ms.
10. **Responsive.** The target is 900×600 and the layout must still work at 720×520.
    - `.stt-w-narrow`: merchant column 200 px.
    - `.stt-w-compact`: the merchant becomes a 96 px strip, scenario cards form a 2×2 grid, overlays take up to 96 % of the width.
    - `.stt-h-short`: hub header 88 px, logo 320 px.
11. **Guards.**
    - Every selector starts with `.stt-app`, except `@font-face`. `@keyframes` names start with `stt-`. No `@import`.
    - The only `url()`s are the two fonts. No class contains `cc-`, and no class segment starts with `ad-`.
    - There is exactly one `!important`: `.stt-app [hidden] { display: none !important; }`.
    - Target length: about 1 350 lines.
12. **Shared contract (`ST.kit.SHARED_CLASSES`).** G, H and J may use these classes but must not redefine them at top level:
    - layout: `stt-app`, `stt-screen`, `stt-overlay`;
    - panel: `stt-panel`, `stt-panel__head`, `stt-panel__title`, `stt-panel__body`, `stt-panel--cream`, `stt-panel--amber`, `stt-stripe-top`;
    - buttons: `stt-btn` and its `--primary`, `--secondary`, `--ghost`, `--danger`, `--sm` and `--lg` variants, plus `stt-icon-btn`;
    - card: `stt-card` and `__media`, `__title`, `__meta`, `__body`, `__foot`;
    - widgets: `stt-tabs`, `stt-tab`, `stt-seg`, `stt-stepper`, `stt-slider`, `stt-toggle`, `stt-select`, `stt-bar`, `stt-bar__fill`, `stt-badge`, `stt-list`, `stt-grid`, `stt-modal`, `stt-modal__box`, `stt-toast`, `stt-tooltip`, `stt-hotkey`;
    - text and decoration: `stt-cr`, `stt-num`, `stt-h1`, `stt-h2`, `stt-label`, `stt-kv`, `stt-bubble`, `stt-trend`, `stt-backdrop`, `stt-backdrop__img`, `stt-scroll`, `stt-empty`, `stt-sep`, `stt-stripe`, `stt-checker`, `stt-icon`, `stt-emblem`, `stt-portrait`;
    - state classes: `is-selected`, `is-disabled`, `is-hidden`, `is-open`;
    - root classes: `stt-reduced`, `stt-grain`, `stt-w-narrow`, `stt-w-compact`, `stt-h-short`.

    Each WP scopes its additions under its own screen root class and uses `--stt-<wp>-*` properties on its own roots.
13. **Music slot.**
    - Base rule: `.stt-app .stt-music-host { position: absolute; right: 12px; bottom: 76px; z-index: 35; width: 220px; height: 40px; border-radius: 8px; overflow: hidden; box-shadow: var(--stt-glow); background: var(--stt-space-1); }`. The slot sits above the HUD and the overlays, so it is visible on the title screen and in pause.
    - Collapsed state: `.stt-app .stt-music-host:not(.is-open) { width: 0; height: 0; opacity: 0; pointer-events: none; box-shadow: none; }`.
    - The slot is never `display: none`, so the frame keeps running.
    - The iframe inside fills it: `.stt-app .stt-music-host iframe { width: 100%; height: 100%; border: 0; }`.

---

### Texts

**Key family owners** (proposed for Part 0; one owner per family, and F writes none of the families it does not own):

| family | owner | F reads it for |
| --- | --- | --- |
| `startrader.goods.*` (incl. `goods.cat.<cat>`), `hull.*`, `equip.*`, `species.*`, `temper.<t>`, `stat.*`, `legal.{legal,restricted,illegal}` | A | cards, filter tabs, temper line, legality badge |
| `startrader.gov.<id>`, `econ.<id>`, `security.<0..5>`, `star.*`, `body.<kind>` | B | hub header |
| `startrader.scenario.<id>.{name,desc}`, `reason.<code>`, `legal.{embargo,back_room}`, npc lines, news, log | C | new career, toasts, badges, speech |
| `startrader.law.status.*`, missions, dialogue | D | hub law badge |
| `startrader.music.*`, `sfx.*` | L | music frame label and title |
| `startrader.end.*` and G's screens | G | – |
| `desktop.app_startrader` | M | root aria-label |

**F's fragment** `assets/startrader/i18n/en/f.json` (flat, in order of introduction), about 420 keys:

| prefix | examples | about |
| --- | --- | --- |
| `startrader.ui.*` | `ok`, `cancel`, `back`, `close`, `yes`, `no`, `listSep`, `buy`, `sell`, `max`, `all`, `retry`, `loading` | 30 |
| `startrader.fmt.*` | `credits` "{n} cr", `creditsK`, `creditsM`, `stardate` "SD {sd}", `days`, `today`, `ago`, `pct`, `ly`, `km`, `Mm`, `popK`, `popM`, `popBn` | 16 |
| `startrader.boot.*`, `startrader.error.*` | `boot.loading`, `error.modules`, `error.sim`, `error.dict` | 8 |
| `startrader.title.*` | `continue`, `newGame`, `load`, `settings`, `help`, `musicBlocked`, `version` | 10 |
| `startrader.newgame.*`, `scenario.<id>.perk` (4 only), `difficulty.<id>.{name,desc}` | `newgame.seedDice`, `scenario.smuggler.perk` | 26 |
| `startrader.slots.*` | `auto`, `slot` "Slot {n}", `empty`, `saved`, `corrupt`, `overwrite`, `delete`, `replaceAuto`, `replaceAutoText` | 16 |
| `startrader.settings.*` | `music`, `sfx`, `muted`, `quality.<q>`, `view.<v>`, `reducedMotion`, `grain`, `controls.<c>`, `musicState.<id>` (one per `ST.music.STATES`), `musicUnlock` | 30 |
| `startrader.help.*` | `key.<action>` (about 22), `<topic>.title` (5), `<topic>.p<n>` (about 25), `keySpace`, `keyTab`, `keyEsc` | 55 |
| `startrader.pause.*` | `title`, `resume`, `save`, `load`, `quit` | 6 |
| `startrader.hub.*` | `tab.<id>`, `tabShort.<id>`, `launch`, `tech`, `unclaimed`, `closed`, `news`, `nextHop`, `nextGate` | 30 |
| `startrader.market.*` | `backRoom`, `frontRoom`, `hold`, `total`, `bestSell`, `stock`, `fuel`, `fillUp`, `refuelled`, `haggle`, `specialty`, `hot`, `noSell`, `filter.all` | 40 |
| `startrader.flow.*` | `autosaved`, `saveFailed`, `view2d`, `noRoute`, `noGate`, `noFee`, `gateTitle`, `gateFee`, `toGate`, `massLocked`, `crime`, `kill`, `scooped`, `quitTitle`, `quitSpace`, `quitSpaceHard`, `loadTitle`, `loadInSpace`, `rescued`, `podded`, `cause.killedBy`, `cause.lost`, `cause.abandoned` | 30 |

F writes no `startrader.cat.*`, `kind.*`, `gov.*`, `econ.*`, `security.*`, `temper.*`, `stat.*`, `legal.*` or `scenario.<id>.{name,desc}` keys.

### Tests

`scripts/test-startrader-ui.mjs` loads the core plus `music-tracks.js` and the F modules in `vm`, with `Intl` and a minimal fake DOM where needed. It prints `PASS <name>`.

1. `ui-files-parse`: `node --check` passes for the 10 F JS files.
2. `ui-line-budget`: every F JS file is below 1 000 lines.
3. `ui-forbidden-tokens`: no `.innerHTML`, `http://`, `https://`, `eval(`, `new Function` or `import(`; one `fetch(`, in `app.js`.
4. `ui-no-literal-confirm`: no F file matches `(confirm|alert)\(\s*['"][^'"]+['"]\s*\)`, and `kit.confirm('x')` throws a TypeError.
5. `ui-load-without-dom`: every F module loads without DOM; `ST.kit`, `ST.flow` and `ST.screens.*` exist; the three kit files merge without overwriting.
6. `kit-el-fake-dom`: class, text, attributes and dataset are set; `on*` attributes and `url(` styles are ignored; the signal is passed on.
7. `kit-text-fallback`: dict → en → `extT` (only when it differs from the key) → key.
8. `kit-fill-unknown`: an unknown placeholder stays literal and missing params do not throw.
9. `kit-text-nested`: nested `TextRef`s resolve; depth 5 returns the bare key; `{cr}`, `{day}`, `{commodity}` and `{list}` format.
10. `kit-fmt-en`: `credits(1234567)` = `"1,234,567 cr"`, `creditsShort(12_500_000)` = `"12.5 M cr"`, `date(14.46)` = `"SD 3,141.5"`, `signed(-3)` uses U+2212.
11. `kit-fmt-no-intl`: without `Intl`, the output matches en.
12. `kit-max-affordable`: matches a linear scan on 200 random monotone functions and stays within the call bound.
13. `flow-settings-sanitize`: garbage, ranges and unknown keys are handled; `lastSlot` is validated.
14. `flow-storage-prefix`: foreign keys are refused; a throwing `setItem` gives false; the memory fallback works.
15. `flow-transitions-table`: every state has entries, every target exists, `boot` reaches only `title`, and `OVERLAYS_IN` names only `OVERLAYS`.
16. `flow-step-count`: dt 0.5 gives 30 steps at ×1 and is capped at 30 at ×4; dt 0.1 gives 6 steps at ×1 and 24 at ×4; leftover `acc` stays below `DT`.
17. `flow-clock-flush`: in a headless flight of 300 frames at 60 fps, `ST.world.advance` (spied) runs at most `ceil(5 s / 1 s) + transitions` times and once before each land and jump; the summed days equal sim seconds / 144.
18. `flow-route-event`: every SimEvent type maps to exactly the targets of rule 10, including `death`.
19. `flow-music-situations`: every id `musicFor` emits over all states and alerts is in `ST.musicTracks.SITUATIONS`; `hyper` is used; `archetypeFor` gives a clan dock `pirate` and unowned space `frontier`.
20. `flow-death-plan`: the 4 outcomes × `autoExists` give exactly the plans of rule 18; `gameover` sets `removeAuto` and `canLoad: false`.
21. `flow-death-difficulties`: headless with the real core, for each of easy, normal with pod, normal without pod and hard, a player kill (via `debug.spawn` and steps) ends as hub status, hub status, end with `canLoad: true`, and end with the auto slot removed.
22. `flow-hard-checkpoint`: a hard career launches and then the session is disposed; `continueGame` leads to `ST.world.death(world, null)` and the end screen; normal difficulty resumes in the hub.
23. `flow-gate-jump`: headless, with a course to another galaxy (H stub or the real `ST.mapView`), the J action confirms the fee, flies to the gate, jumps, and the player arrives with `world.loc.g === toG`.
24. `flow-hyper-mid`: a stub view whose `hyper` never resolves still reaches `space` after duration + grace; `setSystem` runs exactly once.
25. `flow-actions-map`: every key of `ST.flow.ACTION_MAP` is in `ST.input.ACTIONS` when `input.js` loads (otherwise checked against J's contract list); `target_*` map to E modes `hostile`, `nearest` and `next`.
26. `flow-sfx-names`: every cue literal in F files (`play('…')`) is in `ST.sfx.NAMES`.
27. `flow-headless-career`: with stub view, HUD and input plus the real core, music and sfx, newGame → launch → `debug.dock` gives autosave reasons `['newgame', 'launch', 'dock']`, `savedAt` is non-null, and there are no errors.
28. `flow-overlays-port-comm`: `actions.overlay('comm', { convo, sim: null })` opens in the hub; `endComm` closes it without touching any sim; `back()` closes the top overlay first.
29. `newgame-dice-validate`: `diceSeed` is deterministic and matches `/^[a-z]{1,8}(-[a-z]{1,8}){2}$/`; `validate` trims and caps.
30. `hub-available`: tab availability follows `dock.services`; `securityDots(3)` gives 3 filled.
31. `market-rooms-rows`: `roomOf` handles all 8 legality combinations; front, back and held-only rows; the filter works; `eq === s0`.
32. `market-supply-dir`: the trend sign wins; the 0.8/1.2 thresholds hold.
33. `market-portrait-mood`: talk beats events; events expire after 2 500 ms; the base thresholds are ±0.4.
34. `market-situations`: `ST.screens.market.SITUATIONS` ⊆ `ST.npc.SITUATIONS`.
35. `css-scope-guards`: scope, no `cc-` or `ad-`, one `!important`, motion only inside the gate, only the two font URLs, music slot rules present.
36. `css-shared-classes`: every `SHARED_CLASSES` name is defined in the sheet.
37. `i18n-f-coverage`: every `startrader.*` literal in F files exists in `en/f.json` or in its owner's fragment; `f.json` has no key from another owner's family (owner table) and no unused key.

### Risks

- **Shapes owned elsewhere.** C's market, legality, death, save and summary shapes, E's event fields and L's music state are coded from the review's description of their parts. Mitigations: tests 20–28 against the real modules, `typeof` guards, and `debug.snapshot().errors`.
- **Presentation contract adoption.** J and K must switch to `setSystem({world, sim})`, `render(frame)` and `hyper({…, mid})`. Mitigation: the contract is published here for Part 0.12; the hyper grace timeout keeps the flow moving even with a non-conforming view.
- **Strudel unlock.** A parent-page click may not unlock the frame's AudioContext, so the frame's own button is the only sure path. Mitigation: the visible 220×40 slot while `blocked`, no blur handler, and `music.unlock()` on the first gesture.
- **Gate travel through autopilot.** The fee is confirmed before the gate nav is set, but E's autopilot triggers the jump itself. If E's arrival thresholds differ from 600/120, a manual J press at the gate may be refused. Mitigation: test 23 with the real sim.
- **Ironman marker.** Correct handling of `flags.inFlight` relies on C keeping boolean flags through the save sanitiser and on `ST.world.death(world, null)` being supported. Mitigation: test 22.
- **Market speed.** 36 icon canvases plus quote searches could stutter. Mitigation: cards are updated in place, and `maxBuy` is computed only for the selected row.

### API additions

- `ui-kit-text.js` and `ui-kit-icons.js` (new files; with `ui-kit.js` they replace loader row 36, in that order, before `input.js`): line budget, and pure Node-testable text helpers.
- `flow-space.js` (`ST.flowSpace`, internal, right before `flow.js`) and `screens-menus.js` (right after `screens-title.js`): line budget.
- `ST.kit.format.create`, `STARDATE_EPOCH`, `ST.kit.makeText`, `ST.kit.maxAffordable`, `ST.kit.SHARED_CLASSES`, and `ST.kitIcons.attach`: the kit split and shared formatters.
- Kit widgets `toggle`, `select`, `segmented`, `grid`, `hotkey`, `creditsEl`, `modalOpen`, `goodsIcon`, `equipIcon`, `emblem`, `icon`: the widget set of Part F.
- `ST.flow.STATES` (with `end` replacing `gameover`/`victory`, and `comm` moved to the overlays), `OVERLAYS`, `TRANSITIONS`, `OVERLAYS_IN`, `ACTION_MAP`, the constants, `IDLE_INPUT`, `stepCount`, `routeEvent`, `musicFor`, `archetypeFor`, `deathPlan`, `settings`, `storage`: pure, testable flow logic.
- `Flow.resize(w, h, dpr)`, `setActive`, `musicChanged`, `debug`: used by `app.js`.
- `FlowActions.overlay` (alias of `openOverlay`), `commit` (alias of `changed`), `slots`, `course`, `nextHop`, `music`, `setNav`: the names G and H already call, plus read-throughs.
- `ScreenCtx.screen(name)`: a shared screen cache, so the hub tab and the space overlay of `status` are the same instance.
- The presentation contract (`ViewOpts`, `View`, `RenderFrame`, `HudOpts`, `InputOpts`, `ST.input.ACTIONS`, `ST.input.BINDINGS`, `setMode(mode, {surface})`): replaces the `View` line of 0.12 (finding 1).
- `Screen.key?`, `frame?`, `resize?`: keyboard routing, animation and layout.
- `ST.screens.load`, `settings`, `help`, `pause`; `newgame.SCENARIOS`, `FALLBACK_HULLS`, `diceSeed`, `validate`; `help.keyLabel`; `hub.TABS`, `available`, `securityDots`; `market.roomOf`, `rowsFor`, `portraitMood`, `supplyDir`, `SITUATIONS`: menu screens and pure helpers.
- `StarTraderApp.debug.session`, `freeze`; `DebugSnapshot.autosaves`, `course`: harness control.

### Requests to other work packages

- **Coordinator / Part 0:**
  - adopt the presentation contract and the key-family owner table (Texts) into Part 0;
  - change row 36 and add the new files listed under "API additions";
  - give F `scripts/test-startrader-ui.mjs`;
  - in 0.12, record `ST.screens.end` as the single ending screen and the flow state `end`.
- **WP-C:**
  - `ST.world.create({ seed, name, scenario, difficulty })` returns a world docked at the start port and sets `flags.startDay = day`;
  - `ST.world.jump` and `gateJump` call `enter` themselves;
  - `ST.world.death(world, null)` works for the hard checkpoint (no sim; the ship is lost at the launch port);
  - `ST.world.summary` adds `systems` (Σ `known[g].visited.length`) and `galaxies` (number of `known` keys);
  - `ST.save.write(storage, slot, world, { now })` stores `savedAt = now` and keeps refusing worlds in flight (`reason: 'in_flight'`); boolean `flags.inFlight` survives the sanitiser; add a validated exemption for H's `flags.course` (path ≤ 120);
  - export `ST.npc.SITUATIONS` (the 19 ids, including F's 13);
  - `bestKnown` entries carry `{ dockId, price, day }`;
  - `refuel` returns `{ units, paid, reason? }`;
  - write `startrader.reason.<code>` for every trade, refuel and land code; add only `legal.embargo` and `legal.back_room`;
  - expose `ST.player.SCENARIOS = { [id]: { hull, credits, debt } }`.
- **WP-E:**
  - `ST.sim.create(world, { from: 'dock', dockId } | { from: 'jump'|'gate', fromS })`, with no resume mode;
  - the player `dock` event carries `dockId`; `jumpout` carries `toS` and `gate`; `death` is `{ type: 'death', id, killer, pod }` and sets `sim.end = { kind: 'death' }`; `crime` carries `{ id, faction, crime, witnessed, victim }`;
  - nav kind `'gate'` (`setNav(sim, { kind: 'gate' })`): the autopilot arrives at d ≤ 600 and speed ≤ 120 and calls `requestJump(sim, world, null)`; the gate `SimBody` has `kind: 'gate'`;
  - E rule 22: E never calls `ST.world.advance`; the flow flushes at most once per real second and before transitions;
  - `requestDock` and `requestJump` return `{ ok, reason: TextRef }`.
- **WP-D:** `ST.law.crime` is called only by the flow for sim crimes; D owns `startrader.law.status.*` and writes no `legal.*` keys.
- **WP-G:**
  - `ST.screens.end.show({ kind: 'gameover'|'victory', cause: TextRef, canLoad, summary })`;
  - the end model reads `summary.stats.*`, `summary.day`, `summary.trade.key` and `summary.combat.key`;
  - use `actions.goto('end', { kind: 'victory' })` or `actions.victory()`, `actions.commit`, `actions.back`, `actions.overlay('comm', { convo, sim: null })` and `actions.endComm(outcome)`;
  - comm also accepts `{ hail, sim, world }`;
  - status accepts `{ from: 'hub'|'space', section }` and uses `bestKnown(...)[0]`;
  - G may be instantiated once and moved between the hub content and the overlay layer;
  - G drops its `stat.*` keys and uses only `ST.sfx.NAMES` cues.
- **WP-H:**
  - map `show({ from: 'hub'|'space', sim, mode })`;
  - `world.flags.course` is the single course owner;
  - export `ST.mapView.course(world) → Course|null` and `ST.mapView.nextHop(world) → { kind: 'system', s } | { kind: 'gate', toG, toS } | null` (null when `loc.s` is off the path or at the destination);
  - in space, the map calls `ctx.actions.setNav(nav)`; after course edits, `ctx.actions.commit('course')`.
- **WP-I:**
  - `ST.art.draw` opts `{ fit: 'contain', tint }` return false while a sheet is missing; `url(id)` → string|null; `onChange(fn)` → unsubscribe;
  - `load` and `dispose` are ref-counted, one pair per session;
  - `ST.planetArt.thumb(body, px)` → canvas;
  - `ST.portraits.create({ signal })` → `{ draw(ctx, charId, mood, x, y, h), dispose() }`.
- **WP-J:**
  - implement `View` (2D), HUD and Input from the presentation contract word for word;
  - `ACTIONS` includes `pause`, `map`, `status` (KeyI), `help` (F1), `view`, `hail`, `dock`, `jump`, `autopilot`, `cruise`, `board`, `target_next`, `target_nearest`, `target_cycle`, `warp` (KeyX), `zoom_in`, `zoom_out`;
  - export `BINDINGS`; `setMode('flight', { surface })` enables 2D mouse aim on that canvas.
- **WP-K:** implement `View` word for word: `opts.host` (not `parent`), `setSystem({ world, sim })` → Promise, `render(RenderFrame)`, `resize(w, h, dpr)`, `hyper({ duration, palette, mid })` → Promise (call `mid` at half time), `camera(cmd)`.
- **WP-L:**
  - `ST.music.create({ host, src?, volume, muted, label, title, onChange, timers? })`;
  - `state()` → an object with `.state`; export `ST.music.STATES`;
  - add `unlock()`; the iframe fills its host at 100 % and does no positioning of its own (F's slot shows it while `blocked`);
  - `ST.musicTracks.SITUATIONS` includes `title`, `hyper`, `win` and `loss`;
  - `portSituation(dock)` and `flightSituation(sim)` return SITUATIONS ids; title params are `paramsFor('title', 0, 'league')`;
  - `ST.sfx.eventSound(ev, { playerId, x, y }) → { name, opts?, loop? } | null`;
  - `ST.sfx.NAMES` contains `click`, `tab`, `error`, `buy`, `sell`;
  - `sfx.js` and `music-tracks.js` load in `vm` without DOM (for tests 19 and 26);
  - L writes `startrader.music.label` and `startrader.music.title`.
- **WP-M:**
  - list the four StarTrader sheets in `desktopAppMaterialsExempt` ("theme-independent skin: the StarTrader 1970s airbrush game");
  - add `desktop.app_startrader`;
  - the shell ctx passes `isActive` (and `lang` if available);
  - default window size 1280×800.
- **WP-A:** add the stat keys G needs (`stat.dps`, `stat.slots`, `stat.tech`, `stat.mass`); A owns `goods.cat.*`, `temper.*`, `stat.*` and `legal.{legal,restricted,illegal}`.

### Review notes

1. View and HUD interface: fixed once in "Presentation contract" (create opts with `settings` as a function and `seed`, `setSystem({world, sim})` → Promise, `render(RenderFrame)`, `resize(w, h, dpr)`, `hyper({duration, palette, mid})` → Promise, `pick`, optional `project`/`projectEnt`; HUD create/update/message as specified); `setSystem` is called inside `mid`; J and K are asked to implement it word for word.
2. Death result fields: the trigger is the `death` event or `sim.end.kind === 'death'`; C's outcomes are mapped by the pure `deathPlan`; `gameover` removes `auto`; the cause comes from `ev.killer`; the `{kind:'returned'|…}` request is deleted.
3. Duplicate i18n keys: F's enum block is removed; F reads A's `goods.cat`/`temper`/`legal` and B's `gov`/`econ`/`security`/`body`; F adds only `scenario.<id>.perk`; the owner table is in Texts and proposed for Part 0.
4. Market shapes: rows come from `order`/`goods` with `eq = s0`; the room comes from `roomOf(canBuy, canSell, black)`; haggle uses `outcome`; best-known uses `bestKnown()[0]`; refuel reads `paid`; toasts use `reason.<code>`; only C's situation ids are used; the C shape requests are deleted.
5. Save and slot shapes: `read().ok`/`.world`, slots array by `.slot`, location = `dockName || systemName`, `write(…, { now: Date.now() })`; C is asked for `systems` and `galaxies`; G is asked to read nested summary fields.
6. Sim options and events: F passes `{from:'dock', dockId}` or `{from:'jump'|'gate', fromS}` and reads `ev.dockId`. In-flight resume is dropped (C keeps refusing in-flight saves), so E needs no resume mode, and C's `launchFrom`/`arriveFrom` request lapses.
7. Music and sfx wiring: L's create options, `state().state`, `unlock()` on the first gesture, L's situation ids and `portSituation`/`flightSituation`, no F hysteresis, flight sounds through `eventSound`, UI cues only from `NAMES` (`click`, `tab`, `error`, `buy`, `sell`), test 26.
8. Input actions: J's snake_case ids in the rule 13 table, J's create options with `touchHost`, `setMode(mode, {surface})`, and requests for `help`, `status`, `warp` and `BINDINGS`. The mapping keeps the design semantics (R = next hostile → `'hostile'`, Tab = cycle → `'next'`), not the finding's literal swap, because the design fixes "R next hostile, Tab cycle".
9. World clock: `flushClock` runs at most once per real second plus before every transition and save (rule 9, test 17); E rule 22 alignment and `flags.startDay` are requested from E and C.
10. Signature mismatches: all call sites are rewritten to the owner APIs (E options and events, C death and save, View/HUD/Input contract, L music, J actions, `ST.screens.end`, H's `{from, sim, mode}`); there is no `enter()` after a jump; one `ST.art.dispose()` per session matches each `load()`.
11. Duplicate key families: resolved as in 3; test 37 rejects any key from another owner's family.
12. Strudel unlock path: `.stt-music-host` is a visible 220×40 slot at z 35 that collapses only while the state is not `blocked`; the window `blur` handler is removed; activity uses the per-frame `isActive`/visibility check and counts focus inside the music iframe as active.
13. Daily pipeline at 60 Hz: same resolution as 9.
14. `ui-kit.js` size: split into `ui-kit-text.js` (pure), `ui-kit.js` and `ui-kit-icons.js`, loaded before `input.js` and covered by tests 1, 2 and 5.
15. Literal `confirm`: every confirm uses the options object; `kit.confirm` throws on a string; test 4 runs the repo lint pattern.
16. Gate travel: added the `'gate'` nav, `gateAction` (fee check, confirm, approach or jump, `requestJump(null)`), H `nextHop` gate hops, the E requests and headless test 23.
17. Death and ending flow: `rescued` and `pod` go straight to the hub status tab with a toast; `gameover` removes `auto`; one `end` state uses `ST.screens.end`; `commit` and `back` are added; `flags.victory` is left to C; tests 20 and 21 cover the difficulty × pod cases.
18. Unreachable port talk and status: `comm` is an overlay in hub and space and `status` an overlay in space, with an `actions.overlay` alias; a port comm with `sim: null` never touches the sim; KeyI `status` is requested from J; `back()` closes overlays first; test 28.
19. Music ids and archetypes: `musicFor` delegates to L's `SITUATIONS`, `portSituation` and `flightSituation` and uses `hyper`; `archetypeFor` follows L rule 10 (clan → pirate, unowned → frontier); the title uses `'league'`; hysteresis is dropped; test 19.
20. Route ownership: F's Route is removed; H's `flags.course` is the single owner, read through `ST.mapView.course`/`nextHop`; the J key uses `nextHop`, including gates; the C save exemption is requested.
21. Ironman bypass: on hard, `flags.inFlight = true` is saved with the launch autosave and cleared on dock or respawn; on load the marker leads to `ST.world.death(world, null)` (rule 21, test 22); the hard quit confirm says so.

## Part G+H — Shipyard, outfitter, cantina, admin, status, comm, endings and star map (WP-G, WP-H)

### G.0 Shared rules for WP-G and WP-H

1. **Registration and files.** Each screen file starts with `ST.screens = ST.screens || {}` and then sets `ST.screens.<name> = { create(ctx), ...pure helpers }`. `ST.flow` uses these fixed screen names:
   - WP-G: `shipyard`, `outfitter`, `cantina`, `admin`, `status`, `comm`, `gameover`, `victory`.
   - WP-H: `map`.

   `gameover` and `victory` share code in `screens-end.js`.

   This part's file set, with loader positions (Requests, coordinator):

   | file | WP | kind | position |
   | --- | --- | --- | --- |
   | `course.js` | H | core | after `world.js` (27), before `save.js` (28) |
   | `map-math.js` | H | DOM-free presentation | 49a |
   | `map-view.js` | H | dom | 49b |
   | `map-view-system.js` | H | dom | 49c |
   | `screens-shared.js` | G | dom, DOM-free helpers | before `screens-shipyard.js` (53) |

2. **Load-time purity.** No file touches `document`, `window` or `ST.*` at load time. Every helper marked *pure* runs in the Part 0 Node `vm` sandbox once the core modules are loaded. Only `create()` and the functions it returns touch the DOM.
3. **Screen interface** (Part 0.12), plus one optional member:
   - `key(ev) → boolean` returns `true` when the screen used the key. `ST.flow` forwards keys only to the top-most screen.
   - `create(ctx)` builds the root once: `<section class="stt-screen stt-g stt-<name>">` (`stt-h stt-map` for the map).
   - `show(params)` reads all data again.
   - `hide()` stops every rAF loop and disposes every WebGL viewer.
   - `refresh()` reads the data again but keeps the selection.
   - `dispose()` aborts the screen's own `AbortController`. Every listener uses it together with `ctx.signal`.
4. **ScreenCtx** (Part F): `{ el, kit, t, fill, text, fmt, world(), dock(), actions, art, portraits, shipArt, planetArt, sfx, settings, signal }`. G/H use only these members of `ctx.actions`:
   - `goto(name, params)`, `back()`, `changed(reason)`, `isActive()`, `loadSlot(slot)`.
   - `openOverlay` is not used. Comm, status and map are F flow states reached with `goto`.

   G/H use only these members of `ctx.kit` and `ctx.fmt`:
   - `kit.toast(text, tone)` with tone `'info'|'good'|'warn'|'bad'`, and `kit.confirm(title, body) → Promise<boolean>`.
   - `fmt.num(n)`, `fmt.credits(n)`, `fmt.date(day)`. Decimals are produced with `ST.util.round(v, d)` before `fmt.num`.
5. **Mutator results.** ST.* mutators return `{ ok: true, ...extra } | { ok: false, reason, params? }`:
   - WP-C mutators give `reason` as a string code (for example `'no_credits'`, `'no_space'`), whose key is `startrader.reason.<code>`.
   - WP-D mutators give `reason` as a TextRef.
   - Screens never compute an authoritative price. They show the core quotes and only add them up (net = price − trade-in, ammo = n × ammoPrice).
6. **Result handling** goes through `ST.screensG.result(ctx, res, okKey, okParams, okSfx, tag)`:
   - On success it plays `ctx.sfx.play(okSfx)`, shows `kit.toast(fill(okKey, okParams), 'good')`, calls `ctx.actions.changed(tag)` and returns `true`. The caller then runs `refresh()`.
   - On failure it shows `kit.toast(reasonText(ctx, res.reason, res.params), 'warn')`, plays `ctx.sfx.play('ui.error')` and returns `false`.
7. **Lazy art.** Every canvas painter subscribes to `ctx.art.onChange(repaint)` and `ctx.shipArt.onChange(repaint)` and unsubscribes in `dispose()`. Missing art never throws: `ST.shipArt` draws a silhouette, and portraits and icons draw an empty frame.
8. **Canvases.**
   - The backing size is `round(cssSize × min(2, devicePixelRatio))`.
   - Each canvas has a `ResizeObserver`, aborted on dispose, and is painted on demand.
   - A continuous rAF runs only for animation (typewriter, map camera tween, route dash, turntable). It runs only while the screen is shown and `ctx.actions.isActive()` is true, and it is rechecked every frame.
9. **Sound ids.** WP-L must accept these; unknown ids are a no-op: `ui.click`, `ui.tab`, `ui.error`, `yard.buy`, `yard.paint`, `outfit.install`, `outfit.remove`, `outfit.repair`, `outfit.refuel`, `mission.accept`, `admin.pay`, `comm.open`, `comm.type`, `comm.choice`, `map.select`, `map.course`.
10. **Music (Strudel).** Screens never call `ST.music`. `ST.flow` sets the Strudel situation (`ST.musicTracks.SITUATIONS`, played by the Strudel engine that Synth Studio already uses, WP-L) for each flow state:
    - The hub screens use `port`.
    - `gameover` uses `loss` and `victory` uses `win`.
    - `comm` opened by a hostile hail uses `tension`.
    - `map` and `status` keep the current situation.
11. **DOM** is built only with `ctx.el`, using textContent and never `.innerHTML`.
    - Every interactive element is a real `<button>` or `<input>` with a visible focus ring.
    - Images are canvases, or `div`s with `style.backgroundImage = 'url("' + ctx.art.url(id) + '")'` for opaque one-frame images (rooms, key art).
12. **CSS** (sheets `desktop-app-startrader-screens.css` for G and `desktop-app-startrader-map.css` for H):
    1. Every selector starts with `.stt-app`.
    2. Colour values are `var(--…)` references, `transparent`, `currentColor` or `inherit`. No `rgb(`, `hsl(` or named colours anywhere.
    3. Shared tokens come from Part F's custom-property table only (`--stt-amber`, `--stt-good`, `--stt-bad`, `--stt-font-display`, `--stt-space-*` and any other name in that table). G/H never declare `--stt-*` names of their own on `.stt-app`.
    4. **Local palettes.** G declares `--stt-g-*` properties in exactly one rule, `.stt-app .stt-g { … }`. H declares `--stt-h-*` properties in exactly one rule, `.stt-app .stt-h { … }`. Hex literals (`#rrggbb` or `#rrggbbaa`) are allowed only as values of these declarations.
    5. The G block (fixed values):

       ```css
       --stt-g-accent: var(--stt-amber);
       --stt-g-ok: var(--stt-good);
       --stt-g-danger: var(--stt-bad);
       --stt-g-font-head: var(--stt-font-display);
       --stt-g-ink: #e8e2d0;
       --stt-g-ink-dim: #9a9686;
       --stt-g-panel: #10141ce6;
       --stt-g-line: #3a4252;
       --stt-g-scrim: #05070c8c;
       --stt-g-blueprint-bg: #0d2a44;
       --stt-g-blueprint-grid: #2f5f86;
       --stt-g-blueprint-ink: #cfe8ff;
       ```

    6. The H block (fixed values):

       ```css
       --stt-h-accent: var(--stt-amber);
       --stt-h-ink: #e8e2d0;
       --stt-h-ink-dim: #9a9686;
       --stt-h-panel: #0c1018e6;
       --stt-h-line: #34405a;
       ```

    7. Canvas colours are read once per `show()` with `getComputedStyle(root).getPropertyValue('--stt-g-…' | '--stt-h-…')`.
    8. Legend swatches get their colour from JS through `el.style.backgroundColor = <hex from ST.mapMath>`, so the sheets need no data colours.
    9. Transitions and animations sit inside `@media (prefers-reduced-motion: no-preference)` and are also switched off under `.stt-app.stt-reduced`.
13. **Layout.** Screens are laid out for windows of at least 960×600 CSS px. Below 900 px width, two-column layouts stack and the map side panel becomes a bottom sheet that takes 40 % of the height.

### ST.screensG (ui/js/desktop/apps/startrader/screens-shared.js)

**Purpose.** Shared WP-G helpers: result handling, reason texts, canvases, spec bars, reputation bands, emblems and icons. They are defined once and looked up at call time by every G screen.

**Public API**
```js
ST.screensG = {
  result(ctx, res, okKey, okParams, okSfx, tag) → boolean,     // rule G.0.6
  reasonText(ctx, reason, params) → string,                    // reason: string | TextRef | null
  canvas(ctx, cssW, cssH, cls) → { el, c2d, w, h, dpr, resize(cssW, cssH) },
  SPEC: ['hp','shield','speed','accel','turn','cargo','range','fuel'],
  specMax() → { [stat]: number },                              // pure: max over ST.hulls.LIST, cached
  specs(stats, refStats) → Spec[],                             // pure
  repBand(v) → 'hated'|'hostile'|'neutral'|'friendly'|'allied',   // pure
  drawEmblem(c2d, faction, x, y, size),
  drawIcon(c2d, iconRef, x, y, size),                          // iconRef = [sheetId, frame]
  ageDays(world, day) → int,                                   // pure: max(0, floor(world.day − day))
  token(root, name) → string                                   // getComputedStyle(root).getPropertyValue(name).trim()
};
Spec = { stat, value, frac, delta, better }    // frac 0..1, better −1|0|1
```

**Rules**
1. **reasonText:**
   - `reason` null or undefined → `t('startrader.reason.generic')`.
   - `typeof reason === 'string'` → `key = 'startrader.reason.' + reason`. If `t(key) === key`, the generic text is used; otherwise `fill(key, params || {})`.
   - An object with a string `key` (a TextRef) → `s = ctx.text(reason)`. If `s === reason.key`, the generic text is used; otherwise `s`.
   - Anything else → the generic text.
2. **specs:** `frac = clamp(value / specMax()[stat], 0, 1)` and `delta = value − refStats[stat]`.
   - `better = sign(delta)`, or 0 when `|delta| < 1e-6`.
   - When `refStats` is null, `delta = 0` and `better = 0`.
3. **repBand:** `v ≤ −60` hated, `v ≤ −20` hostile, `v < 20` neutral, `v < 60` friendly, otherwise allied.
4. **drawEmblem:** `e = ST.factions.emblem(faction)` gives `{ sheet, frame }`. It draws `ST.art.draw(c2d, e.sheet, e.frame, x, y, size, size, { tint: faction.colors.a })`.
5. `drawIcon` calls `ST.art.draw(c2d, iconRef[0], iconRef[1], x, y, size, size)`.
6. `canvas` applies G.0.8 and returns a backing store already scaled by `dpr` (`c2d.setTransform(dpr, 0, 0, dpr, 0, 0)`).

**Uses.** `ST.hulls.LIST`, `ST.factions.emblem`, `ST.art.draw`, `ST.util.clamp`.

### ST.screens.shipyard (ui/js/desktop/apps/startrader/screens-shipyard.js)

**Purpose.** Buy hulls at this dock's shipyard: hull list, hero picture, spec bars with a comparison, side blueprint, an optional live 3D turntable and the trade-in. The paint shop repaints the current ship.

**Wireframe**
```
+--------------------------------------------------------------------------------+
| room-shipyard-core|frontier (full bleed)                     [Paint shop] [3D] |
| +-HULLS--------------+ +-HERO 16:10------------------------------------------+ |
| | > MULE (yours)     | |        hero sprite / 3D turntable                   | |
| |   SPARROW  12 400  | +-----------------------------------------------------+ |
| |   DRIFTER  48 000  | | SPECS          candidate  vs yours                  | |
| |   CARAVEL (locked) | | Hull    ███████░░  420  +60 ▲   ... 8 bars          | |
| +--------------------+ | Slots P2 S1 T1 U3   Mass 140 t   Tech 4             | |
| | Trade-in: 9 800 cr | +-BLUEPRINT (side)-----------------------------------+ |
| +--------------------+ | grid  ═══ ship side silhouette ═══   |<- 28 m ->|   | |
|                        | Price 48 000  Trade-in −9 800  Net 38 200 [BUY]     | |
+--------------------------------------------------------------------------------+
Paint shop (panel over the hero area): presets row, Paint A (20), Paint B (20), Glow (8), price, [Apply] [Cancel]
```

**Public API**
```js
ST.screens.shipyard = {
  create(ctx) → Screen,                          // show(params?: { hull?: hullId })
  model(world, dock) → YardModel,                // pure
  previewLivery(world, hullId) → Livery|null,    // pure
  SWATCHES: string[20], GLOWS: string[8],
  PRESETS: { id, a, b, glow }[4]                 // fixed retro combos; 'default' and 'faction' are computed
};
Livery    = { a, b, glow }                       // '#rrggbb'
YardModel = { credits, tradeIn, current: { hull, stats, specs: Spec[] }, rows: YardRow[] }
YardRow   = { hull, price, net, ok, reason, current, affordable, stats, specs: Spec[], length }
//  reason: string code | TextRef | null (as delivered by ST.player.shipyardStock; 'same' for the current row)
```

**Rules**
1. `model` reads `stock = ST.player.shipyardStock(world, dock)`, which returns `StockRow[] = { id, price, ok, reason }`.
2. `tradeIn = ST.ships.value(world.player.ship)`, `current.stats = ST.ships.stats(player.ship)` and `current.specs = specs(current.stats, null)`.
3. For each row:
   - `stats = ST.ships.stats(ST.ships.create(id, {}))` and `specs = specs(stats, current.stats)`.
   - `net = price − tradeIn`. It may be negative, in which case the player receives credits.
   - `affordable = credits ≥ max(0, net)`.
4. **Row order.** The player's current hull is always row 0, with `current: true, ok: false, reason: 'same'`. It is added even when the dock does not stock it, using `ST.hulls.get(hull).price`. The other rows are sorted by price ascending, then by id.
5. `length = ST.shipArt.info(hull, 'side')?.length ?? 2 × ST.hulls.get(hull).radius`. It is shown with `startrader.yard.length {m}`, where `m` has 1 decimal.
6. **Selection.** The default selection is `params.hull`, otherwise the first `ok` row, otherwise row 0. ArrowUp and ArrowDown move the selection, and Enter opens the buy confirmation.
7. **Hero:** a 16:10 canvas at the panel width, drawn with `ST.shipArt.draw(c, hull, 'hero', previewLivery, cx, cy, { fit: [w × 0.84, h × 0.84] })`. When motion is allowed, the sprite bobs ±3 px with a 4 s period. Under reduced motion it does not move.
8. **Spec bars:** the 8 `SPEC` stats.
   - The bar fill is `frac`, and a tick marks the current ship's `frac`.
   - The delta shows as `+n ▲` (better 1), `−n ▼` (better −1) or `=`.
   - `turn` is rounded to 2 decimals; everything else is an integer.
9. **Text row:** the slots as `P{primary} S{secondary} T{turret} U{utility}` from `ST.hulls.get(hull).slots`, then mass, `techMin`, and cargo, with `+{hidden}` when `hidden > 0`.
10. **Blueprint:**
    - The side sprite is drawn into an offscreen canvas and composited with `'source-in'` in `token(root, '--stt-g-blueprint-ink')`.
    - Underneath is a 16 px grid in `--stt-g-blueprint-grid` on `--stt-g-blueprint-bg`.
    - A dimension line is labelled `startrader.yard.length`.
    - The tokens are read once per `show()`.
11. **Turntable:**
    - The [3D] toggle is shown only when `ST.shipViewer` exists, `ctx.settings.view !== '2d'` and `ctx.settings.quality !== 'low'`.
    - Turning it on calls `viewer = ST.shipViewer.create({ host: heroBox, hullId, livery, reducedMotion, signal })`. A null result or an exception shows the toast `startrader.yard.no3d` (tone `info`) and hides the toggle until `dispose`.
    - A selection change or a paint preview calls `viewer.set(hullId, livery)`.
    - `hide()` and `dispose()` call `viewer.dispose()`, so at most one viewer is alive.
    - The toggle state is remembered for the session only.
12. **Buy:**
    - [BUY] is enabled iff `row.ok && row.affordable`.
    - A disabled button's tooltip is `reasonText(ctx, row.reason)` when `!row.ok`, else `reasonText(ctx, 'no_credits')`.
    - A click opens `kit.confirm(t('startrader.yard.confirm_title'), fill('startrader.yard.confirm_body', { hull, price, tradein, net }))`. When `ST.ships.cargoUsed(player) > row.stats.cargo`, the body adds `startrader.yard.confirm_cargo {n}` with `n` = the excess.
    - On OK it calls `ST.player.buyShip(world, dock, hull)` and then `result(ctx, res, 'startrader.yard.bought', { hull: t(ST.hulls.nameKey(hull)) }, 'yard.buy', 'shipyard')`. On success it selects the new row 0.
13. **Paint shop:**
    - It is available only for the current ship and needs `dock.services.shipyard ≥ 1`.
    - The working livery starts as `previewLivery(world, player.ship.hull)`. Swatch clicks set `a`, `b` or `glow`. Every change repaints the hero and calls `viewer?.set`.
    - Presets:
      - `default`: `ST.ships.defaultLivery(hull)`.
      - `faction`: `ST.factions.livery(ST.factions.get(seed, ownerKey))` with `ownerKey = ST.diplomacy.ownerKey(seed, ST.world.diplo(world), loc.s)`. Hidden when ownerKey is null.
      - The 4 entries of `PRESETS`.
    - When a preset or swatch produces `null` (the default livery), swatch editing starts from `{ a: SWATCHES[0], b: SWATCHES[3], glow: GLOWS[0] }`.
    - The price is `ST.player.prices(world, dock).paint`.
    - [Apply] calls `ST.player.paint(world, dock, livery)` and then `result(..., 'startrader.yard.painted', {}, 'yard.paint', 'shipyard')`.
    - [Cancel] and Esc restore the saved livery in the preview.
14. **Paint data:**
    - `SWATCHES` = `#f2ead8 #d8d4c8 #8c8f94 #2b2d33 #e0752d #f2b632 #c8402c #8e2b3a #e86f8a #7a4fa0 #2f5fa8 #4fa3c7 #1f7a6e #6c9a3a #a3b23a #7a5232 #c49a6c #f0e050 #1c3a5e #ffffff`.
    - `GLOWS` = `#ffb060 #ff6a3a #ffe680 #7fe0ff #7f9bff #c07fff #7fff9e #ffffff`.
    - `PRESETS` = sunset `{#f2b632,#c8402c,#ffb060}`, checker `{#f2ead8,#2b2d33,#7fe0ff}`, navy `{#1c3a5e,#d8d4c8,#7f9bff}`, desert `{#c49a6c,#7a5232,#ff6a3a}`.
    - These are JS data, not CSS.
15. **Backdrop:** `room-shipyard-frontier` when `dock.tech ≤ 4` or `dock.economy ∈ ST.galaxy.ECONOMY_ROUGH` (WP-B). Otherwise `room-shipyard-core`.
16. **previewLivery** returns `player.ship.livery` when `hullId === player.ship.hull` and the livery is non-null. Otherwise it returns `ST.ships.defaultLivery(hullId)`.

**Uses.** `ST.player.shipyardStock`, `ST.player.buyShip`, `ST.player.paint`, `ST.ships.create`, `ST.ships.stats`, `ST.ships.value`, `ST.ships.cargoUsed`, `ST.ships.defaultLivery`, `ST.hulls.get`, `ST.hulls.nameKey`, `ST.hulls.descKey`, `ST.shipArt.draw`, `ST.shipArt.info`, `ST.shipArt.onChange`, `ST.shipViewer.create`, `ST.factions.get`, `ST.factions.livery`, `ST.diplomacy.ownerKey`, `ST.world.diplo`, `ST.art.url`, `ST.art.onChange`, `ST.screensG.*`. Requested: `ST.player.prices` (WP-C) and `ST.galaxy.ECONOMY_ROUGH` (WP-B).

### ST.screens.outfitter (ui/js/desktop/apps/startrader/screens-outfitter.js)

**Purpose.** Fit equipment on a top-view blueprint whose slot markers sit at the real hardpoints, buy ammunition, and repair and refuel the ship. At outfitter tier 0 the screen opens in services-only mode.

**Wireframe**
```
+--------------------------------------------------------------------------------+
| room-outfitter                                                                 |
| +-BLUEPRINT (top, nose up)--+ +-SLOTS-----------------+ +-ITEMS--------------+ |
| |        (P1)  (P2)         | | PRIMARY 1  Pulse laser| |[Wpn][Sec][Tur][Def]| |
| |    (S1) /\  (S2)          | | SECONDARY 1 Seeker 6/8| |[Drv][Cargo][Sys]   | |
| |        |T1|               | | UTILITY 1  Shield Mk1 | | ▣ Beam laser  T2   | |
| |   utility strip: U1 U2 U3 | | ...                   | |   2 400 cr  3 t    | |
| +---------------------------+ +-----------------------+ +--------------------+ |
| | DELTA  Shield +80 ▲  Energy −10 ▼  Mass +3 ▼  DPS +14 ▲                     | |
| | [Install 2 400]  [Remove +1 100]   Ammo [−][ 4 ][+] = 120 cr [Buy ammo]     | |
| | SERVICES  Hull 312/420  [Repair 880]   Fuel 6.2/12  [+1 15] [Fill 87]       | |
+--------------------------------------------------------------------------------+
```

**Public API**
```js
ST.screens.outfitter = {
  create(ctx) → Screen,                                   // show(params?: { slot?, index? })
  model(world, dock, sel) → OutfitModel,                  // pure; sel = { slot, index } | null
  category(itemId) → 'primary'|'secondary'|'turret'|'defence'|'drive'|'cargo'|'systems',   // pure
  markers(hullId, spriteInfo, hardpointsPx) → Marker[],   // pure
  delta(ship, slot, index, itemId) → Delta[],             // pure; itemId null = removal
  ammoCap(ship, itemId) → int,                            // pure
  fillUnits(fuel, cap, credits, price) → number           // pure, tenths of a unit
};
OutfitModel = { tier, slots: SlotRow[], items: ItemRow[], services: Services }
SlotRow  = { slot, index, item: itemId|null, ammo: int|null, ammoCap: int|null }
ItemRow  = { id, cat, price, sell, ok, reason, fits: boolean, fitReason: string|TextRef|null }
Services = { hp, maxHp, repairCost, fuel, fuelCap, fuelPrice, fillUnits }
Marker   = { slot, index, x, y }          // pixel space of the 'top' sprite
Delta    = { stat, from, to, better }     // better −1|0|1
```

**Rules**
1. **Slot rows** come in the order primary, secondary, turret, utility.
   - For each kind, `index` runs 0..`ST.hulls.get(hull).slots[slot] − 1`, and `item = ship.fit[slot][index] ?? null`. Rows are counted from the hull slots, never from the fit array length.
   - For an item with `weapon.ammo > 0`: `ammo = ship.ammo[item] ?? 0` and `ammoCap = ammoCap(ship, item)`. Otherwise both are null.
2. **ammoCap** = `weapon.ammo × (the number of fit entries equal to itemId over all slots)`, or 0 when the item has no `weapon.ammo`.
3. **Items:**
   - `ST.player.outfitterStock(world, dock)` gives `StockRow[]`. The list is filtered to `ST.equipment.get(id).slot === sel.slot` (all items without a selection) and to the active tab.
   - `sell = ST.player.itemSellPrice(world, dock, id)`.
   - `fits` and `fitReason` come from `ST.ships.canFit(ship, sel.slot, sel.index, id)`, which gives `{ ok, reason }`. Without a selection, `fits = false` and `fitReason = null`.
   - Rows are sorted by tier, then price, then id.
4. **category:** `item.slot` for primary, secondary and turret. For utility items it uses this table; ids that are not listed map to `systems`.

   | cat | ids |
   | --- | --- |
   | defence | shield_1-3, armour_1-3, ecm, point_defence, cloak |
   | drive | engine_1-3, afterburner, jump_drive_1-3, fuel_scoop |
   | cargo | cargo_rack, hidden_compartment, cargo_scoop, tractor_beam |
   | systems | scanner_1-3, trade_computer, repair_drone, escape_pod, docking_computer |

   The tabs are Wpn (primary), Sec, Tur, Def, Drv, Cargo and Sys. Selecting a weapon slot switches to its tab; a utility slot switches to Def.
5. **markers:**
   - When `hardpointsPx = ST.shipArt.hardpoints(hullId, 'top')` is non-null, its `[px, py]` entries are used per slot kind and index. Missing indexes fall back to the generated layout.
   - **Generated layout.** `w, h` come from `spriteInfo`, or 384×384 when it is null, with `cx = w/2`, `cy = h/2`. With `n` = the slot count of the kind:
     - primary k: `x = cx + (k − (n−1)/2) × 0.16w`, `y = cy − 0.38h`
     - secondary k: `x = cx + (k % 2 ? 1 : −1) × 0.30w`, `y = cy + (0.02 + 0.12 × floor(k/2)) h`
     - turret k: `x = cx`, `y = cy + (−0.06 + 0.16k) h`
   - **Separation.** Marker pairs closer than 22 px are pushed apart along x until they are 22 px apart, in index order. Results are clamped into `[11, w − 11]`.
   - Utility slots never get markers. They are a chip strip under the sprite.
6. **Blueprint:** the shipyard blueprint style, with `ST.shipArt.draw(c, hull, 'top', livery, …)` fitted to the box.
   - A marker is a 20 px ring: filled when occupied, dashed when empty, and in `--stt-g-accent` when selected.
   - The hit-test radius is 14 px. Hovering shows the item name in a tooltip.
7. **delta:**
   - `from = ST.ships.stats(ship)`. For `to`: `copy = ST.util.deepCopy(ship)`, then `ST.ships.fit(copy, slot, index, itemId)`, then `ST.ships.stats(copy)`.
   - Stats: hp, shield, energy, speed, accel, turn, cargo, hidden, fuel, range, mass, dps.
   - A stat is kept when `|to − from| ≥ 0.005 × max(1, |from|)`.
   - `better = sign(to − from)`, negated for `mass`.
8. **Install:**
   - The button is enabled iff `row.ok && row.fits && credits ≥ row.price − installedSell`, where `installedSell` = the `itemSellPrice` of the item in the slot, or 0.
   - When the slot holds a different item, `kit.confirm` with `startrader.outfit.replace {old, new, refund}` comes first.
   - Then `ST.player.buyItem(world, dock, sel.slot, sel.index, id)`, which refunds the replaced item (WP-C), and `result(..., 'startrader.outfit.installed', { item }, 'outfit.install', 'outfitter')`.
9. **Remove:** enabled when the slot is occupied. It calls `ST.player.sellItem(world, dock, slot, index)` with `startrader.outfit.removed {item, credits}` and sfx `outfit.remove`.
10. **Ammo:**
    - Shown when the selected slot's item has `weapon.ammo > 0`.
    - The stepper runs from 1 to `ammoCap − ammo` and defaults to `min(ammoCap − ammo, floor(credits / ammoPrice))`. It is disabled when that maximum is 0.
    - The cost shown is `n × weapon.ammoPrice`.
    - It calls `ST.player.buyAmmo(world, dock, item, n)` with okKey `startrader.outfit.ammo_bought {n}`.
11. **Repair:**
    - `repairCost = ST.ships.repairCost(ship)`. The button is disabled when the cost is 0.
    - It calls `ST.player.repair(world, dock)` with `startrader.outfit.repaired` and sfx `outfit.repair`.
12. **Refuel:**
    - `fuelPrice = ST.economy.fuelPrice(world, dock)` and `fuelCap = stats.fuel`.
    - `fillUnits = max(0, min(floor((cap − fuel) × 10) / 10, floor(credits / price × 10) / 10))`.
    - [+1] buys `min(1, fillUnits)` and [Fill] buys `fillUnits`. Both are disabled at 0.
    - The cost shown is `ceil(units × price)`.
    - It calls `ST.player.refuel(world, dock, units)` with okKey `startrader.outfit.refuelled {units}` and sfx `outfit.refuel`.
13. **Tier 0** (`dock.services.outfitter === 0`): the blueprint and slots are read-only, the item column shows `startrader.outfit.no_outfitter`, and the services stay active.
14. **Keys:** Tab cycles the slots, ArrowUp and ArrowDown move through the items, Enter installs, Delete removes, R repairs and F fills the tank. Keys go through `key(ev)`.
15. **Icons:** `ST.equipment.get(id).icon` via `drawIcon`. The repair button uses `['equip-7', 5]` and refuel uses `['goods-2', 1]`.

**Uses.** `ST.player.outfitterStock`, `ST.player.buyItem`, `ST.player.sellItem`, `ST.player.buyAmmo`, `ST.player.repair`, `ST.player.refuel`, `ST.ships.stats`, `ST.ships.canFit`, `ST.ships.fit`, `ST.ships.repairCost`, `ST.economy.fuelPrice`, `ST.equipment.get`, `ST.equipment.nameKey`, `ST.equipment.descKey`, `ST.hulls.get`, `ST.shipArt.draw`, `ST.shipArt.info`, `ST.shipArt.onChange`, `ST.art.draw`, `ST.util.deepCopy`, `ST.screensG.*`. Requested: `ST.shipArt.hardpoints` (WP-I) and `ST.player.itemSellPrice` (WP-C).

### ST.screens.cantina (ui/js/desktop/apps/startrader/screens-cantina.js)

**Purpose.** A backdrop room with a bartender who opens port talk (greeting, and drinks for rumours, both run by WP-D's port tree), plus the mission board and the list of active missions.

**Wireframe**
```
+--------------------------------------------------------------------------------+
| room-cantina-core|frontier|pirate (full bleed)                                 |
| +-BARTENDER----------+  +-MISSION BOARD---------[Board 5] [Active 2/6]-------+ |
| |  bust (b-*)        |  | +-card--------------------------------------------+ | |
| |  mood 0 idle       |  | |(giver) "Sealed parcel to Vesh Prime"            | | |
| +--------------------+  | |  brief / objective   -> Vesh Prime   8 d left   | | |
| | "What'll it be,    |  | |  Risk ●●○○○  Cargo ▣ 2 t  Reward 4 200          | | |
| |  stranger?"        |  | |                                 [Details][Take] | | |
| | [Talk] [Rumours]   |  | +-------------------------------------------------+ | |
| +--------------------+  +-----------------------------------------------------+ |
+--------------------------------------------------------------------------------+
```

**Public API**
```js
ST.screens.cantina = {
  create(ctx) → Screen,                         // show(params?: { tab?: 'board'|'active' })
  room(dock) → 'cantina-core'|'cantina-frontier'|'cantina-pirate',   // pure
  bartender(world, dock) → NpcRef,              // pure, deterministic
  TOPICS: [{ id: 'greet', key: 'startrader.cantina.talk' }, { id: 'rumour', key: 'startrader.cantina.rumours' }],
  card(world, mission) → Card,                  // pure
  cards(world, dock) → Card[],                  // board offers; board caching happens inside ST.missions.board
  activeCards(world) → Card[]                   // pure
};
Card = { id, mission: Mission, view: MissionView, portrait: charId, reward: int,
         daysLeft: number|null, riskPips: 0..5 }
// MissionView is WP-D's describe() result; G reads only:
//   title: TextRef, brief: TextRef, objective: TextRef, risk: 0..5, dest: TextRef|string|null,
//   cargo: { id, qty } | null, daysLeft: number|null
```

**Rules**
1. **room:**
   - `cantina-pirate` when `dock.government ∈ {pirate, anarchy}` or `dock.economy === ST.galaxy.ECONOMY_PIRATE`.
   - Else `cantina-frontier` when `dock.tech ≤ 3` or `dock.economy === ST.galaxy.ECONOMY_FRONTIER`.
   - Else `cantina-core`.
2. **bartender** = `ST.npc.make(ST.rng.stream(world.seed, 'bartender', dock.id), 'bartender', { dock })`. When `make` returns a char that is not one of `b-ossari-1, b-human-1, b-myrr-1`, the copy uses `char = ['b-ossari-1','b-human-1','b-myrr-1'][ST.rng.hash32(dock.id) % 3]`.
3. **Port talk.** The buttons [Talk] and [Rumours] call `convo = ST.dialogue.portTalk(world, dock, 'bartender', topic.id)` with topic ids `greet` and `rumour`, which are node ids of D's port tree.
   - With a non-null convo, the screen calls `ctx.actions.goto('comm', { convo, sim: null })`. The flow comes back here with `back()` and `show()`, which re-reads the data.
   - A null convo shows the toast `startrader.cantina.no_talk` (tone `info`).
   - The drink price, the 3-per-day limit and the rumour flags belong to WP-D's tree. G holds no drink state.
4. **Bust:** `ST.portraits.draw(c, char, mood, x, y, h)` with `h` = 92 % of the box height and mood 0. The idle bubble text is `startrader.cantina.bartender_idle {name}`.
5. **card:**
   - `view = ST.missions.describe(world, m)`, `portrait = m.giver.char` (drawn at 64 px, mood 0) and `reward = m.reward`.
   - `daysLeft = view.daysLeft ?? (m.deadline != null ? max(0, ST.util.round(m.deadline − world.day, 1)) : null)`.
   - `riskPips = clamp(round(view.risk), 0, 5)`.
   - Rendered fields: title, brief, `dest` (`ctx.text` when it is a TextRef, plain text when it is a string, hidden when null), `startrader.cantina.days_left {days}`, five risk pips, the cargo icon with `qty t`, and the reward with `fmt.credits`.
   - [Details] expands `objective` inline.
6. **cards** = `ST.missions.board(world, dock).map(card)`, sorted by reward descending, then id. An empty board shows `startrader.cantina.empty_board`.
7. **Take** calls `ST.missions.accept(world, dock, id)`, then `result(..., 'startrader.cantina.accepted', { title: ctx.text(view.title) }, 'mission.accept', 'missions')`. A failure reason is D's TextRef, shown through `reasonText`. The Active tab label is `startrader.cantina.active {n}` with `n = ST.missions.active(world).length`.
8. **activeCards** = `ST.missions.active(world).map(card)`, sorted by `daysLeft` ascending (null last).
   - [Abandon] asks `kit.confirm(t('startrader.cantina.abandon'), fill('startrader.cantina.abandon_body', { title }))`.
   - Then `ST.missions.abandon(world, id)` with okKey `startrader.cantina.abandoned`.
9. When `dock.services.cantina` is false, WP-F hides the tab. If the screen is reached anyway, it shows `startrader.cantina.closed`.

**Uses.** `ST.npc.make`, `ST.rng.stream`, `ST.rng.hash32`, `ST.dialogue.portTalk`, `ST.missions.board`, `ST.missions.describe`, `ST.missions.accept`, `ST.missions.active`, `ST.missions.abandon`, `ST.portraits.draw`, `ST.art.url`, `ST.art.onChange`, `ST.util.round`, `ST.util.clamp`, `ST.screensG.*`. Requested: `ST.galaxy.ECONOMY_PIRATE` and `ECONOMY_FRONTIER` (WP-B).

### ST.screens.admin (ui/js/desktop/apps/startrader/screens-admin.js)

**Purpose.** The admin office:
- legal standing and fines
- reputation
- bank loan
- insurance
- bounty claims
- letters of marque
- the gate pass
- the Trade Dynasty charter
- bribes and forged papers on shady worlds

**Wireframe**
```
+--------------------------------------------------------------------------------+
| room-admin   (official o-*)  OFFICE OF <owner faction>  [emblem]   [Talk]      |
| +-LEGAL---------------------------------+ +-REPUTATION------------------------+ |
| | Faction        Status    Fine  Bounty | | [em] Kesh League   ███▌    +34 frd| |
| | Kesh League    offender  1 200   — [Pay]| [em] Red Maw (clan) −40 hst       | |
| | Vor Empire     wanted     —   8 000 (elsewhere)  ---- other galaxies ----   | |
| | [Bribe 2 000]  [Forge papers 6 000]   | +-BANK------------------------------+ |
| +---------------------------------------+ | Debt 12 000  Max 40 000           | |
| +-BOUNTIES--------+ +-MARQUE-----------+  | Loan [1k][5k][20k]  Repay [−][+]  | |
| | [Claim]         | | vs Vor 15 000 [Buy]| +-----------------------------------+ |
| +-INSURANCE-------+ +-GATE PASS--------+  +-TRADE DYNASTY CHARTER------------+ |
| | Active to 412.0 | | owned            |  | 25 000 000 cr          [Buy]     | |
+--------------------------------------------------------------------------------+
```

**Public API**
```js
ST.screens.admin = {
  create(ctx) → Screen,
  model(world, dock) → AdminModel               // pure
};
AdminModel = {
  owner: Faction|null, official: NpcRef, shady: boolean, refused: boolean,
  legal: { faction: Faction, level, fine, bounty, payable: boolean }[],
  rep:   { faction: Faction, value, band, elsewhere: boolean }[],
  bank:  { debt, loanMax, credits, interest },
  insurance: { active: boolean, until: number|null, price },
  marque: { vs: Faction, price, ok, reason, held: boolean }[],
  gate: { owned: boolean, price },
  charter: { price, affordable: boolean },
  prices: PriceList
}
```

**Rules**
1. **owner** = `ST.factions.get(seed, k)` with `k = ST.diplomacy.ownerKey(seed, ST.world.diplo(world), loc.s)`, or null when `k` is null (unowned frontier).
2. **official** = `ST.npc.make(ST.rng.stream(seed, 'official', dock.id), 'official', { dock })`. Its char is one of `o-human-1, o-chitari-1, o-synth-1`, with the `hash32` fallback as in the cantina.
3. **Legal rows:**
   - The keys are the union of `ST.factions.list(seed, loc.g)` (majors and clans) and the keys of `player.legal`. Each gets `s = ST.law.status(world, key)`, which returns `{ level: 'clean'|'offender'|'wanted'|'fugitive', fine, bounty }`.
   - A row is shown when `level !== 'clean'`, or when the faction is the owner. The owner is always shown, first; the rest follow by key.
   - `payable = (owner && key === owner.key && s.fine > 0)`. The other rows show `startrader.admin.pay_elsewhere`.
   - The level label is `startrader.legal.<level>` (WP-D).
   - [Pay] calls `ST.law.payFine(world, key)` with okKey `startrader.admin.fine_paid {amount, faction}`, sfx `admin.pay` and tag `'legal'`.
4. **refused** = `owner && ST.law.status(world, owner.key).level === 'fugitive'`. WP-F's dock refusal normally prevents this. When it happens, every section except Legal is disabled with `startrader.admin.refused`.
5. **Reputation rows:**
   - First the current-galaxy majors and clans, with `ST.player.rep(world, key)`, sorted by value descending, then key.
   - Then, under a divider, the factions of other galaxies from `player.rep` with `|value| ≥ 1` (`elsewhere: true`, via `ST.factions.get(seed, key)`).
   - The bar spans −100..100 from its centre and is coloured by band: hated and hostile `--stt-g-danger`, neutral `--stt-g-ink-dim`, friendly and allied `--stt-g-ok`.
   - Clans carry `startrader.admin.clan`. The band label is `startrader.admin.band_<band>`.
6. **shady** = `dock.government ∈ {anarchy, pirate}` or `dock.services.blackMarket`.
   - [Bribe] (`ST.law.bribe(world, dock)`, price `prices.bribe`) is shown only when `shady` or the owner's level is `offender` or `wanted`.
   - [Forge papers] (`ST.law.forge(world, dock)`) is shown only when `shady`.
   - Failures are reported through `reasonText`.
7. **Bank:**
   - `loanMax = prices.loanMax` and `interest = prices.interest` (daily percent, shown with 2 decimals in `startrader.admin.interest {pct}`).
   - The loan buttons offer 1 000, 5 000 and 20 000. Each is disabled when `debt + amount > loanMax`, and calls `ST.player.loan(world, amount)`.
   - Repay is a stepper in steps of 1 000 up to `min(debt, credits)`, plus [All] (`min(debt, credits)`). It calls `ST.player.repay(world, n)`.
8. **Insurance:**
   - `active = !!player.insurance && player.insurance.until > world.day`.
   - [Insure] calls `ST.player.insure(world, dock)` and shows `prices.insurance` and `startrader.admin.insure_note`. It is disabled while active.
   - While active, the section shows `startrader.admin.insured_until {date}` with `fmt.date(until)`.
9. **Bounties:** [Claim] calls `r = ST.law.claimBounties(world, dock)`.
   - When `r.ok && r.count === 0`, the screen shows the toast `startrader.admin.no_claims` (tone `info`).
   - Otherwise it uses `result(..., 'startrader.admin.claimed', { count, amount })`.
10. **Marque rows** (only with an owner): for every `e` in `ST.diplomacy.enemiesOf(state, owner.index)` with `ST.diplomacy.atWar(state, owner.index, e)`:
    - `vsKey = 'g' + loc.g + '-f' + e`, `q = ST.law.marqueQuote(world, dock, vsKey)` (`{ ok, price, reason }`, reason a TextRef) and `held = ST.law.hasMarque(world, owner.key, vsKey)`.
    - [Buy] is enabled iff `q.ok && !held`. It calls `ST.law.buyMarque(world, dock, vsKey)`.
    - With no war, the section shows `startrader.admin.no_war`.
11. **Gate pass:** `owned = player.passes.gate` and the price is `prices.gatePass`. [Buy] calls `ST.player.buyGatePass(world, dock)`. When owned, it shows `startrader.admin.gate_owned`.
12. **Charter:**
    - The price is `prices.charter` (25 000 000). [Buy] is enabled iff `credits ≥ price`. Further core reasons come from the result.
    - `kit.confirm` with `startrader.admin.charter_confirm` comes first. Then `ST.player.buyCharter(world, dock)`.
    - On `ok` the screen calls `ctx.actions.changed('charter')` and then `ctx.actions.goto('victory', {})`.
13. **Talk:** [Talk to official] calls `ST.dialogue.portTalk(world, dock, 'official', 'greet')`. With a non-null convo it calls `ctx.actions.goto('comm', { convo, sim: null })`.
14. All money uses `ctx.fmt.credits`. Lists longer than their card scroll inside the card. Every successful mutator passes tag `'admin'` to `changed` (except Pay, which passes `'legal'`, and the charter, which passes `'charter'`).

**Uses.** `ST.diplomacy.ownerKey`, `ST.diplomacy.enemiesOf`, `ST.diplomacy.atWar`, `ST.world.diplo`, `ST.factions.list`, `ST.factions.get`, `ST.npc.make`, `ST.rng.stream`, `ST.rng.hash32`, `ST.law.status`, `ST.law.payFine`, `ST.law.bribe`, `ST.law.forge`, `ST.law.claimBounties`, `ST.law.buyMarque`, `ST.law.hasMarque`, `ST.player.rep`, `ST.player.loan`, `ST.player.repay`, `ST.player.insure`, `ST.player.buyGatePass`, `ST.player.buyCharter`, `ST.dialogue.portTalk`, `ST.portraits.draw`, `ST.art.url`, `ST.screensG.*`. Additions of other WPs: `ST.law.marqueQuote` (WP-D) and `ST.player.prices` (WP-C, requested).

### ST.screens.status (ui/js/desktop/apps/startrader/screens-status.js)

**Purpose.** The ship and captain overview, available while docked and in space. Its sections are ship, cargo, missions, news, log and ranks.

**Wireframe**
```
+--------------------------------------------------------------------------------+
| [Ship] [Cargo] [Missions] [News] [Log] [Ranks]                         [Close] |
| SHIP:  hero sprite (livery) | "Wandering Gull" — Mule  Hull 380/420  Fuel 8.4  |
|                             | spec bars (8) | fit list with icons + ammo n/cap  |
| CARGO: Commodity  Qty  Avg cost  Here(legal)  Best known sell (where, age)  HOT |
| NEWS:  [event art 96x54] date  "War declared between ..."   (newest first)     |
| LOG:   date  Bought 12 Ore at Kor IV ...                                        |
| RANKS: Trade: Broker (next 120 000)  Combat: Competent  Notoriety ▮▮▯▯          |
+--------------------------------------------------------------------------------+
```

**Public API**
```js
ST.screens.status = {
  create(ctx) → Screen,      // show(params?: { section?: 'ship'|'cargo'|'missions'|'news'|'log'|'ranks', sim?: Sim })
  manifest(world, dock) → CargoRow[],         // pure; dock may be null (in space)
  SECTIONS: ['ship','cargo','missions','news','log','ranks']
};
CargoRow = { id, qty, avg, hot, legality: 'legal'|'restricted'|'illegal'|null, best: { dockId, price, day } | null }
```

**Rules**
1. **Ship section:**
   - The hero canvas uses `ST.screens.shipyard.previewLivery(world, ship.hull)`.
   - The 8 bars are `specs(ST.ships.stats(ship), null)`, with hp from `ship.hp` against `stats.hp` and fuel from `ship.fuel` against `stats.fuel`.
   - Value is `ST.ships.value`. Insurance shows `startrader.status.insured {date}` or `uninsured`.
   - The fit list follows the outfitter slot order, with icons and ammo `n/cap`.
   - With `params.sim`, hp, shield and energy are read from `ST.sim.player(sim)`.
2. **Cargo section:**
   - `manifest` takes the `player.cargo` entries with `qty > 0`, sorted by the index of `ST.goods.get(id).cat` in `ST.goods.CATEGORIES`, then by id.
   - `avg = round(cost / qty)`.
   - `hot = entry.hot > 0`, shown as a flag in `--stt-g-danger` with the count.
   - `legality = dock ? ST.economy.legality(world, dock, id) : null`.
   - `best = ST.economy.bestKnown(world, id, 'sell')`, with age from `ageDays` and the dock name from `ST.galaxy.dock(seed, best.dockId).name`.
   - The footer shows used / capacity from `ST.ships.cargoUsed` and `ST.ships.cargoFree`.
3. **Missions section:** `ST.screens.cantina.activeCards(world)`, read-only. [Abandon] is shown only while docked.
4. **News section:**
   - `world.news`, newest first, 20 per page with [More].
   - Items with `art` draw `ST.art.draw(c, 'event-' + art, 0, …)` at 96×54. The others draw nothing.
   - The date uses `fmt.date(item.day)`.
   - A filter chip (on by default) limits the list to `item.g === loc.g`.
5. **Log section:** `world.log`, shown with `ctx.text(entry.text)` and `fmt.date(entry.day)`, 30 per page.
6. **Ranks section:**
   - `r = ST.player.ranks(world)` returns `{ trade: { key, index, next }, combat: { key, index, next }, notoriety: 0..4 }`, where `next` is a threshold or null.
   - Net worth comes from `ST.player.netWorth(world)`.
   - The career numbers come from `player.stats` (profit, trades, jumps, kills, piracy, bounties, missions, days, distance) and the visited counts in `world.known`.
7. **Opening and keys:**
   - The screen opens from the hub and from space as the F state `status` with `{ section }`. The default section is `ship`. The sim is paused by F.
   - Esc and I close it with `ctx.actions.back()`. Keys 1–6 switch sections.

**Uses.** `ST.ships.stats`, `ST.ships.value`, `ST.ships.cargoUsed`, `ST.ships.cargoFree`, `ST.economy.legality`, `ST.economy.bestKnown`, `ST.galaxy.dock`, `ST.goods.get`, `ST.goods.nameKey`, `ST.goods.CATEGORIES`, `ST.equipment.get`, `ST.player.ranks`, `ST.player.netWorth`, `ST.sim.player`, `ST.shipArt.draw`, `ST.art.draw`, `ST.screens.cantina.activeCards`, `ST.screens.shipyard.previewLivery`, `ST.screensG.*`.

### ST.screens.comm (ui/js/desktop/apps/startrader/screens-comm.js)

**Purpose.** The F flow state `comm`, used for hails and port talks. It drives `ST.dialogue` and shows a portrait with moods (or an event illustration), typewriter text and up to 6 numbered choices with hints.

**Wireframe**
```
+--------------------------------------------------------------------------------+
|                    (scrim --stt-g-scrim over whatever F keeps below)           |
|  +-COMM: "Red Maw raider  'Grinning Saw'"  [faction emblem]---------------+    |
|  | +----------+  "Cut your engines, trader. Your hold or your hull."      |    |
|  | | portrait |  [1] Pay 500 credits            (you have 2 300)         |    |
|  | | or event |  [2] Dump the cargo                                      |    |
|  | |  art     |  [3] Bluff: "Navy escort is 2 minutes out"  (shrewd: hard)|   |
|  | +----------+  [4] Open fire                                           |    |
|  +------------------------------------------------------------------------+    |
+--------------------------------------------------------------------------------+
```

**Public API**
```js
ST.screens.comm = {
  create(ctx) → Screen,      // show({ convo: Convo, sim: Sim|null, onDone?: (convo) => void })
  revealCount(len, ms, cps) → int,          // pure: min(len, floor(ms × cps / 1000))
  choiceForKey(choices, key) → Choice|null  // pure
};
// WP-D shapes (requested):
Convo  = { id, kind, npc: NpcRef|null, art: string|null, title: TextRef|null, faction: factionKey|null,
           node: { id, text: TextRef, mood: 0|1|2|3, choices: Choice[] }, done: boolean, outcome: object|null }
Choice = { id, text: TextRef, hint: TextRef|null, enabled: boolean, cancel: boolean }
```

**Rules**
1. On `show`, the screen plays `comm.open` and renders `convo.node`. The text is `ctx.text(node.text)`.
2. **Typewriter:** 40 characters per second.
   - One `comm.type` sound plays per 3 revealed non-space characters, at most 12 per second.
   - While typing, the portrait alternates mood 0 and 1 every 160 ms. When typing ends it shows `node.mood`.
   - Under reduced motion (the setting or the media query), the text appears at once with `node.mood`.
   - A click on the text, Space or Enter while typing reveals everything.
3. **Choices** appear when the text is complete, numbered 1..n with n ≤ 6. Entries beyond 6 are ignored. A disabled choice is greyed but still shows its hint (`ctx.text(choice.hint)`).
4. **choiceForKey:**
   - `'1'..'6'` map to `choices[k−1]` when that choice exists and is enabled.
   - `'Escape'` maps to the first enabled choice with `cancel: true`.
   - Anything else returns null.
5. **Picking a choice** plays `comm.choice` and calls `next = ST.dialogue.choose(world, sim, convo, choice.id) || convo`.
   - If `next.done`, the screen calls `params.onDone?.(next)`, then `ctx.actions.changed('comm')` and `ctx.actions.back()`.
   - Otherwise it renders `next.node`.
6. Input is locked for 250 ms after every node change, so a held key cannot skip a decision.
7. **Image:** `ST.portraits.draw(c, npc.char, mood, …)` when `convo.npc` is set and `convo.art` is null. Otherwise `ST.art.draw(c, 'event-' + convo.art, 0, …)`, which covers distress beacons and derelicts.
8. **Title and emblem:** the title is `ctx.text(convo.title)`, or the NPC name. When `convo.faction` is set, the emblem uses `drawEmblem(ST.factions.get(seed, convo.faction))`.
9. The comm screen never mutates the sim itself. For hails, F passes an `onDone` that calls `ST.simHails.apply(sim, world, outcome)`. Port talks pass none.
10. **Modal:** `key()` returns true for every key while the screen is shown. F still handles its shell shortcuts before forwarding. Clicking the scrim does nothing.

**Uses.** `ST.dialogue.choose`, `ST.portraits.draw`, `ST.art.draw`, `ST.factions.get`, `ST.screensG.drawEmblem`.

### ST.screens.gameover and ST.screens.victory (ui/js/desktop/apps/startrader/screens-end.js)

**Purpose.** The game-over and victory screens, with key art and the career in numbers. Both are registered from one file and share one implementation.

**Wireframe**
```
+--------------------------------------------------------------------------------+
| key-gameover | key-victory (full bleed, vignette)                              |
|                    GAME OVER  /  TRADE DYNASTY FOUNDED                         |
|                    "Destroyed by Grinning Saw near Kor IV"                     |
|   | Days 412.6  Net worth 1.2 M  Profit 980 k  Trades 312  Jumps 140     |     |
|   | Systems 61  Galaxies 3  Kills 22  Bounties 9  Missions 31            |     |
|   | Trade rank: Magnate   Combat rank: Dangerous                         |     |
|   [Load autosave]  [New game]  [Title]        /   [Keep flying] [Title]        |
+--------------------------------------------------------------------------------+
```

**Public API**
```js
ST.screens.gameover = { create(ctx) → Screen,   // show({ cause?: TextRef|null, canLoad?: boolean })
                        model(world) → EndModel };                  // pure
ST.screens.victory  = { create(ctx) → Screen,   // show({})
                        model(world) → EndModel };                  // pure
ST.screens.endModel(world, kind) → EndModel     // pure, shared implementation
EndModel = { kind: 'gameover'|'victory', art, titleKey,
             stats: { key, value, fmt: 'num'|'credits'|'date'|'text' }[] }
```

**Rules**
1. `art = 'key-' + kind` and `titleKey = 'startrader.end.' + kind`.
2. **Stats:** `s = ST.world.summary(world)` returns `{ days, netWorth, profit, trades, jumps, systems, galaxies, kills, bounties, missions, tradeRank: TextRef, combatRank: TextRef }`.
   - They appear in exactly that order with the keys `startrader.end.stat_<field>`.
   - fmt: `days` → `date`; `netWorth` and `profit` → `credits`; the two ranks → `text` (shown with `ctx.text`); everything else → `num`.
3. **Cause:** `cause` is shown with `ctx.text(cause)`, otherwise `startrader.end.cause_unknown`.
4. **Game-over buttons:**
   - [Load autosave] (`ctx.actions.loadSlot('auto')`) is shown iff `params.canLoad`. F decides this from the difficulty and whether the slot exists; it is never shown on hard.
   - [New game] calls `ctx.actions.goto('newgame')`. [Title] calls `ctx.actions.goto('title')`.
5. **Victory buttons:** [Keep flying] calls `ctx.actions.back()`. [Title] calls `goto('title')`. The log entry is written by `buyCharter` in core.
6. **Motion:** the title fades in over 1.2 s and the numbers count up over 1.5 s with `ST.util.smooth`, only when motion is allowed. Otherwise the final values show at once.

**Uses.** `ST.world.summary`, `ST.art.url`, `ST.util.smooth`.

### ST.course (ui/js/desktop/apps/startrader/course.js) — core, WP-H

**Purpose.** The single owner of the set course (`world.course`) and the universe path search. It is DOM-free so that `ST.flow`, `ST.hud`, the sim (WP-E) and the map all share one route state.

**Public API**
```js
ST.course = {
  get(world) → Course|null,
  set(world, course: { g, path: s[], toG?: number|null }),     // throws Error('course') on invalid input
  clear(world),
  nextHop(world) → Hop|null,                                   // query
  step(world) → 'none'|'onroute'|'arrived'|'replanned'|'lost',
  galaxyPath(universe, fromG, toG) → g[] | null,               // query
  gatePlan(world, g, fromS, toG) → { gate, path, jumps } | null,   // query: fewest-jump route to a gate leading to toG
  sanitize(value) → Course|null                                // pure; used by ST.save.import
};
Course = { g, path: s[], toG: number|null, day }
Hop    = { kind: 'jump', s } | { kind: 'gate', s, toG }
```

**Rules**
1. **Storage:** the course is stored at `world.course` (`Course | null`, part of World; requested from WP-C). No other module writes it. `get` returns `world.course ?? null`.
2. **set:**
   - It requires `course.g === world.loc.g`, a non-empty `path` of integers, and `path[0] === world.loc.s`. Otherwise it throws `Error('course')`.
   - It writes `world.course = { g, path: path.slice(), toG: course.toG ?? null, day: world.day }`.
3. **clear:** `world.course = null`.
4. **nextHop:** with `c = get(world)` and `L = world.loc`:
   - null if `c` is null or `c.g !== L.g`. Otherwise `i = c.path.indexOf(L.s)`.
   - `i < 0` → null.
   - `i < len − 1` → `{ kind: 'jump', s: path[i+1] }`.
   - Otherwise, when `c.toG !== null`: `nextG = galaxyPath(universe, L.g, c.toG)[1]` and `gate = ST.routes.gateOf(galaxy, L.s)`. When `gate && gate.toG === nextG`, the result is `{ kind: 'gate', s: L.s, toG: nextG }`.
   - Otherwise null.
5. **gatePlan:**
   - Among `galaxy.gates` with `toG === nextG` (`nextG = galaxyPath(…, g, toG)[1]`), it plans from `fromS` to `gate.s` with `ST.routes.plan(galaxy, fromS, gate.s, stats)`.
   - When `gate.s === fromS`, the path is `[fromS]` with 0 jumps.
   - It picks the fewest jumps; ties go to the lower `gate.s`. It returns null when no gate leads there or no plan exists.
6. **step** is called by WP-F after every `ST.world.enter` and after a save is loaded:
   - No course → `'none'`.
   - `L.g !== c.g`:
     - `L.g === c.toG` → clear and return `'arrived'`.
     - Otherwise `p = gatePlan(world, L.g, L.s, c.toG)`. With a plan, it calls `set(world, { g: L.g, path: p.path, toG: c.toG })` and returns `'replanned'`. Without one it clears and returns `'lost'`.
   - Same galaxy, with `i = path.indexOf(L.s)`:
     - `i === len − 1 && c.toG === null` → clear and return `'arrived'`.
     - `i ≥ 0` → `'onroute'`.
     - `i < 0`: when `c.toG === null`, it plans from `L.s` to `path[len−1]`. Otherwise it uses `gatePlan(world, L.g, L.s, c.toG)`. A plan sets the course and returns `'replanned'`; none clears and returns `'lost'`.
   - Every plan uses `stats = ST.ships.stats(world.player.ship)`.
7. **galaxyPath:** BFS over `stub.links`, visiting neighbours in ascending g. It returns `[fromG, …, toG]`, `[fromG]` when the two are equal, and null when there is no path.
8. **sanitize:** returns a fresh Course when all of these hold:
   - `value` is a plain object.
   - `g` is an integer 0..63.
   - `path` is a non-empty array of integers ≥ 0.
   - `toG` is null or an integer 0..63.
   - `day` is a finite number.

   Otherwise it returns null.
9. Module-level caches only (galaxyPath results keyed by `seed|from|to`). There is no randomness.

**Uses.** `ST.galaxy.universe`, `ST.galaxy.galaxy`, `ST.routes.plan`, `ST.routes.gateOf`, `ST.ships.stats`.

### ST.mapMath (ui/js/desktop/apps/startrader/map-math.js)

**Purpose.** The pure maths and colour data of the star map: camera fit, transforms, zoom, picking, overlay colours, price cells and jump reach. It is DOM-free, so the Node suite can test it.

**Public API**
```js
ST.mapMath = {
  fit(mode, w, h, bounds) → Cam,                       // bounds = { x0, y0, x1, y1 } in mode space
  toScreen(cam, mode, w, h, x, y) → [sx, sy],
  toWorld(cam, mode, w, h, sx, sy) → [x, y],
  zoomAt(cam, mode, w, h, sx, sy, factor) → Cam,       // clamped to ZOOM[mode] × z0
  pick(points, sx, sy, radiusPx) → int,                // points: [sx, sy][]; −1 if none
  ZOOM: { galaxy: [0.8, 10], system: [0.8, 40], universe: [0.8, 4] },
  STAR_PX: { O: 4.5, B: 4, A: 3.5, F: 3.2, G: 3, K: 2.8, M: 2.4, WD: 2, NS: 2, BIN: 3.4 },
  STANCE: { hostile: '#e04a3a', neutral: '#d8d4c8', friendly: '#6cc56a' },
  securityColor(level) → '#rrggbb',
  economyColor(economyId) → '#rrggbb',
  priceCell(world, g, s, commodityId, side) → PriceCell | null,
  reach(stats, fuel) → { range, fuelReach },
  // aliases for DOM callers (F, J); they forward to ST.course at call time:
  nextHop(world) → Hop|null
};
Cam       = { cx, cy, zoom, z0 }
PriceCell = { price, day, dockId, ratio, color, alpha }
```

**Rules**
1. **Coordinate spaces:**
   - galaxy: 0..1000, y down: `sx = w/2 + (x − cx)·zoom` and `sy = h/2 + (y − cy)·zoom`.
   - system: sim units, y up: `sy = h/2 − (y − cy)·zoom`.
   - universe: `GalaxyStub.mx, my` (0..1) × 1000, y down.
2. **fit:** `z0 = min(w / (x1 − x0), h / (y1 − y0))`, centred on the bounds, with `zoom = z0`. The bounds the renderer passes:
   - galaxy: the systems' bounding box padded by 40.
   - system: `±(max body orbit + 3 000)`.
   - universe: 0..1000 padded by 60.
3. **zoomAt** keeps the world point under `(sx, sy)` fixed (round-trip error < 0.5 px) and clamps `zoom` to `[ZOOM[mode][0] × z0, ZOOM[mode][1] × z0]`.
4. **pick** returns the index of the nearest point within `radiusPx`. Ties go to the lower index.
5. **securityColor**, levels 0..5: `#d8402f #e07a2f #e0b42f #b8d040 #6cc56a #3fa7d6`. Values are clamped and rounded.
6. **economyColor:**
   - agri `#7cc35a`, mining `#b08a5a`, industrial `#a9b4c2`, refinery `#d9a441`, hightech `#5ab8e8`, tourism `#e86fb0`, military `#c8402c`, research `#9a7fe0`, trade hub `#f2d24a`, frontier `#8c7a5a`, pirate haven `#5a2a2a`.
   - Unknown ids or no dockable give `#6a6f78`.
   - The table is keyed by WP-B's economy ids (`ST.galaxy.ECONOMIES`, requested).
7. **priceCell:**
   - Over `ST.galaxy.dockables(ST.galaxy.system(seed, g, s))`, it reads `world.known[g]?.prices[dockId]`. `buy` is the price the player pays and `sell` the price the player receives.
   - It takes the minimum `buy[id]` (side `'buy'`) or the maximum `sell[id]` (side `'sell'`), with that entry's `day`. Ties go to the newer day.
   - `ratio = price / ST.goods.get(id).base` and `u = clamp(invLerp(0.6, 1.6, ratio), 0, 1)`. For `'sell'`, `u = 1 − u`.
   - `color = ST.util.mixHex('#3fbf6a', '#e04a3a', u)`.
   - `alpha = clamp(1 − age/60, 0.35, 1)` with `age = world.day − day`.
   - It returns null when there is no data.
8. **reach:** `range = stats.range` and `fuelReach = fuel / stats.fuelRate` (Infinity when `fuelRate` is 0).

**Uses.** `ST.galaxy.system`, `ST.galaxy.dockables`, `ST.goods.get`, `ST.util.clamp`, `ST.util.invLerp`, `ST.util.mixHex`, `ST.course.nextHop`.

### ST.mapView (ui/js/desktop/apps/startrader/map-view.js and map-view-system.js)

**Purpose.** The canvas renderer and input handler of the star map. `map-view.js` holds the camera, input, the galaxy mode and the frame loop. `map-view-system.js` registers the system and universe modes as `ST.mapViewModes.system` and `ST.mapViewModes.universe`.

**Public API**
```js
ST.mapView = { create(opts: MapOpts) → MapView };
ST.mapViewModes = {                          // map-view-system.js; galaxy mode lives inside map-view.js
  system:   { bounds(data), data(world, target, sim), draw(c2d, cam, w, h, data, look), points(data, cam, w, h) → Pick[] & {sx, sy} },
  universe: { bounds(data), data(world), draw(c2d, cam, w, h, data, look), points(data, cam, w, h) }
};
MapOpts = { canvas, world: () => World, sim: Sim|null, art, planetArt, accent: '#rrggbb',
            reducedMotion: () => boolean, onHover(pick|null, sx, sy), onSelect(pick|null, dbl: boolean), signal }
MapView = { setMode(mode, target?), setOverlay(name, opts?), setRoute(route|null), focus(target, animate),
            render(), resize(), dispose(),
            key(ev) → boolean, setActive(on), setSim(sim|null), state() → { mode, g, s, overlay, commodity, side, cam } }
Pick  = { kind: 'system'|'gate'|'body'|'ship'|'galaxy', g, s?: int, bodyId?: string, entId?: int }
// mode: 'galaxy'|'system'|'universe'; overlay: 'none'|'political'|'economy'|'security'|'price'
// setOverlay('price', { commodity, side: 'buy'|'sell' })
// setRoute draws a planned (not yet set) route: { g, path: s[] } | null. The set course is read from ST.course.get.
// focus target: { g?, s?, x?, y?, zoom? }
```

**Rules: input and frame loop**
1. **Zoom:**
   - The wheel factor is `1.15 ^ (−deltaY / 100)`, clamped per event to [0.5, 2], around the cursor (`ST.mapMath.zoomAt`).
   - `+` and `-` zoom by 1.25 around the centre.
2. **Pan:**
   - A primary-button drag pans, with pointer capture.
   - Arrow keys and WASD move 48 px per keydown and 600 px/s while held. The rAF runs only while a key is held.
   - Home or C centres on the current location.
   - The centre is clamped to the padded bounds.
3. **Touch:**
   - Two pointers zoom by the ratio of their distances around the midpoint and pan with the midpoint.
   - A tap (under 6 px of movement and under 400 ms) selects.
   - A double tap or double click within 350 ms sends `onSelect(pick, true)`.
4. **Picking:** `pick` uses 12 px (16 px for touch pointers). Hover sends `onHover`, throttled to one call per rAF frame.
5. **Painting:**
   - `render()` draws synchronously. Otherwise painting happens on demand (dirty flag).
   - The rAF is used only for the camera tween (`focus(…, true)`, 320 ms, `ST.util.smooth`), the planned-route dash (20 fps, only when `!reducedMotion()`) and held pan keys.
   - `setActive(false)` cancels every rAF. The backing store is DPR-scaled (G.0.8).

**Rules: galaxy mode (map-view.js)**

6. **Data:**
   - `galaxy = ST.galaxy.galaxy(seed, g)`.
   - `state = (g === loc.g) ? ST.world.diplo(world) : world.diplo[g]`.
   - The owner of system s is `ST.diplomacy.ownerOf(state, s)` when a state exists, else `galaxy.owner0[s]`.
   - Visited systems: `world.known[g]?.visited ?? []`.
7. **Layers** in draw order:
   1. **Sky:** fill `palette.sky`, then the `map-galaxy` art at alpha 0.45 (cover, parallax 0.3).
   2. **Territory haze:** an offscreen 512×512 canvas covering 0..1000. Each owned system adds a radial gradient of radius 55 in `faction.colors.a`, alpha 0.20 at the centre and 0 at the edge (0.34 with the political overlay). It is cached by `g + overlay + owners.join(',')` and drawn through the camera.
   3. **Lanes:** `galaxy.lanes`, 1 px in `palette.c` at alpha 0.35.
   4. **Gates:** a 9 px ring with 4 ticks at each `galaxy.gates[i].s`. The target galaxy name is drawn at zoom ≥ 1.4·z0.
   5. **Jump circles** around the current system, from `ST.mapMath.reach(ST.ships.stats(ship), ship.fuel)`: a dashed circle of radius `range` in `opts.accent`, plus a solid circle of radius `fuelReach` when `fuelReach < range`.
   6. **Routes:**
      - The set course (`ST.course.get(world)` with `course.g === g`) is a 2.5 px polyline in `opts.accent` with hop numbers.
      - The planned route from `setRoute` is dashed, and the dash offset animates only when motion is allowed.
   7. **Stars:** colour from `ST.planetArt.starColor(cls)`. The radius in px is `STAR_PX[cls] × min(2.5, zoom/z0)^0.5`. Binaries get a companion dot offset by 1.6·r. Unvisited systems are drawn at alpha 0.55, visited ones at 1.
   8. **Labels:** 11 px `"Share Tech Mono", monospace`, drawn when zoom ≥ 1.6·z0, and always for the current, selected, hovered, visited and on-route systems. A greedy collision pass keeps labels in that priority order.
   9. **Marks:** the selection ring (2 px, accent), the hover ring (1 px), and the current-location triangle, which pulses at 1 Hz only when motion is allowed.
8. **Overlays** recolour the star dots:
   - political: haze alpha 0.34, plus a red ✕ (`#e04a3a`) where `ST.diplomacy.frontline(seed, state, s)` is true.
   - economy: `economyColor` of the first dockable. Pirate havens get a `#e04a3a` rim.
   - security: `securityColor(ST.diplomacy.security(seed, state, s))`, or `System.security0` without a state.
   - price: `priceCell`. A system without data is grey `#6a6f78` at alpha 0.3. The price text is drawn at zoom ≥ 1.5·z0.

**Rules: system and universe modes (map-view-system.js)**

9. **System mode** targets `{ g, s }`, by default the current location.
   - **Body positions:** `ST.sim.bodyAt(body, system, world.day)` when it exists. Otherwise `(orbit·cos angle, orbit·sin angle)`, with moons adding their parent's position. When `opts.sim` is set and the system is the current one, `sim.bodies` is used.
   - Orbits are 1 px circles at alpha 0.25. The belt `r0..r1` is a hatched ring.
   - Bodies are drawn with `ST.planetArt.sphere(c2d, body, sx, sy, max(3, radius·zoom), { light: [0, 0] })`. The star is a glow disc of at least 6 px.
   - Dockables get a ring at radius `radius + 400`.
   - No-jump zones are 2 500-unit discs around every body, shaded at alpha 0.06, with the label `startrader.map.jump_zone`. The text is passed in through `look.labels`.
   - **Traffic:** with a sim, `ST.sim.contacts(sim)` gives triangles coloured by `STANCE`, and the player is an accent arrow with its heading.
   - Picks return `'body'` and `'ship'`.
10. **Universe mode:**
    - The 64 stubs are glyphs of radius `4 + 6·size` in `palette.a`, with a shape icon of 2–4 arcs.
    - Links are 1 px lines. The current galaxy gets an accent ring. Galaxies with `world.known[g]` are drawn at alpha 1, the others at 0.5.
    - The background is the `map-universe` art.
    - Picks return `'galaxy'`.
11. Neither file writes to `world`. Display texts arrive through `look = { labels: { [key]: string }, accent, ink, dim }`, which `ST.screens.map` builds with `t`.

**Uses.** `ST.mapMath.*`, `ST.course.get`, `ST.galaxy.universe`, `ST.galaxy.galaxy`, `ST.galaxy.system`, `ST.galaxy.dockables`, `ST.diplomacy.ownerOf`, `ST.diplomacy.security`, `ST.diplomacy.frontline`, `ST.world.diplo`, `ST.factions.list`, `ST.ships.stats`, `ST.planetArt.starColor`, `ST.planetArt.sphere`, `ST.art.draw`, `ST.art.onChange`, `ST.sim.contacts`, `ST.util.smooth`. Requested, optional: `ST.sim.bodyAt` (WP-E).

### ST.screens.map (ui/js/desktop/apps/startrader/screens-map.js)

**Purpose.** The star map screen around `ST.mapView`: mode tabs, overlay bar, search, hover tooltip, system side panel, route planning and "set course". It works from the hub and from space; from space the sim is paused by the flow.

**Wireframe**
```
+--------------------------------------------------------------------------------+
| [System] [Galaxy] [Universe]   Overlay: (none)(political)(economy)(security)   |
|  (price ▾ [goods icons grid] buy|sell)    Search [______]           [M] Close  |
| +-CANVAS---------------------------------------------------+ +-SIDE PANEL----+ |
| |   haze, lanes, stars, route 1-2-3, jump circles           | | ★ Kor (K)     | |
| |        [tooltip: Kor  52.4 u  2.31 d  fuel 3.1  in range] | | [em] Kesh Lg. | |
| |                                                           | | Sec ●●●○○ Tr 3| |
| |                                                           | | Bodies / Dock | |
| |                                                           | | Prices (3 d)  | |
| +-legend: faction chips | security ramp | price ramp + age--+ | 3 jumps 7.2 d | |
|                                                              |[Plan][Set crs]| |
+--------------------------------------------------------------------------------+
```

**Public API**
```js
ST.screens.map = {
  create(ctx) → Screen,   // show({ from: 'hub'|'space', sim?: Sim, mode?: 'system'|'galaxy'|'universe', g?, s? })
  panel(world, g, s) → SystemPanel,       // pure
  tooltip(world, g, s) → TipModel,        // pure
  search(world, g, query) → { s, name, dockId: string|null }[]   // pure, ≤ 8
};
SystemPanel = { system, owner: Faction|null, security, traffic, visited: boolean,
                bodies: { body, kindKey, dock: Dockable|null }[],
                docks: { dock, prices: { day, age, rows: { id, buy, sell }[] } | null }[],
                gate: { toG, toName, fee: int|null } | null }
TipModel    = { name, dist: number|null, days: number|null, fuel: number|null,
                check: { ok, lane, reason } | null }
```

**Rules**
1. **show:**
   - The default mode is `galaxy` from the hub and `system` from space.
   - It calls `mv.setSim(params.sim || null)`, `mv.setActive(true)` and focuses the current location.
   - The overlay comes from the screen's session memory, starting at `none`.
   - From space, the header shows `startrader.map.paused`.
   - M or Esc closes with `ctx.actions.back()`.
2. **Keys:**
   - 1, 2 and 3 switch modes. O cycles the overlays. `/` focuses search.
   - Enter on a selection plans the route, and a second Enter sets the course.
   - Other keys go to `mv.key(ev)`. Keys typed in the search input stay in it.
3. **search:** a case-insensitive prefix match over `galaxy.systems[].name`, then dockable names, without duplicate systems, ordered by name. A result focuses and selects the system.
4. **tooltip** (current galaxy):
   - `dist = ST.routes.distance(galaxy, loc.s, s)` (1 decimal) and `days = ST.routes.jumpDays(dist)` (2 decimals).
   - `check = ST.routes.check(galaxy, loc.s, s, stats, ship.fuel)` → `{ ok, fuel, lane, reason }`, with `fuel = check.fuel`.
   - The label is `startrader.map.in_range`, `lane`, `out_of_range` or `no_fuel`: `in_range` when ok, `lane` when ok via a lane, and otherwise by `reason ∈ {range, fuel}`.
   - In another galaxy, only `name` is set and the other fields are null.
5. **panel:**
   - **Star:** `startrader.star.<cls>`, plus the owner and its emblem.
   - **Security and traffic:** from `ST.diplomacy.security` and `traffic`, or `security0` and `traffic0` without a state.
   - **Bodies:** `ST.planetArt.thumb(body, 40)` (a canvas, appended as is), `startrader.body.<kind>` and the name.
   - **Dockables:** name, `startrader.econ.<id>` and `startrader.gov.<id>` are always shown. Tech and services only when the system is visited; otherwise `startrader.map.no_survey`.
   - **Prices**, when `world.known[g].prices[dockId]` exists: the 6 ids with the lowest `buy / base` and the 3 with the highest `sell / base`, without duplicates. Each row has an icon, buy and sell, under `startrader.map.age {days}` (`startrader.map.today` when the age is under 1).
   - **Gate:** a gate system shows `startrader.map.gate_to {galaxy}` and `fee = ST.routes.gateFee(seed, g, toG)`. When `player.passes.gate` is true, `fee` is null and the panel shows `startrader.map.gate_pass`.
6. **Plan** (a selection in the current galaxy, not the current system):
   - `p = ST.routes.plan(galaxy, loc.s, s, stats)` gives `{ path, jumps, fuel, days } | null`.
   - With a plan, it calls `mv.setRoute({ g, path: p.path })` and shows `startrader.map.route {jumps, days, fuel}`. When `p.fuel > ship.fuel`, it adds the warning `startrader.map.route_fuel`.
   - Without a plan, it shows the toast `startrader.map.no_route` (tone `warn`).
7. **Set course:**
   - `ST.course.set(world, { g, path: p.path, toG: null })`, then `mv.setRoute(null)`, `ctx.actions.changed('course')`, sfx `map.course` and the toast `startrader.map.course_set {name, jumps}` (tone `good`).
   - From space it also calls `ST.sim.setNav(params.sim, { kind: 'jump', id: hop.s, x: 0, y: 0 })` with `hop = ST.course.nextHop(world)`. WP-E computes the jump point.
   - [Clear course] calls `ST.course.clear(world)` and then `changed('course')`.
8. **Universe mode:**
   - Selecting galaxy G shows its name, `startrader.shape.<shape>`, whether it was visited, and the number of gate hops `ST.course.galaxyPath(universe, loc.g, G).length − 1`.
   - With `gp = ST.course.gatePlan(world, loc.g, loc.s, G)`, it shows `startrader.map.gate_hint {system, galaxy}`. [Set course to gate] calls `ST.course.set(world, { g: loc.g, path: gp.path, toG: G })` and then `changed('course')`.
   - A double click opens galaxy mode for G, read-only: Plan and Set course are disabled with `startrader.map.other_galaxy`.
9. **System mode:**
   - Clicking a body shows its kind, radius and dockable summary.
   - From space, [Set nav] calls `ST.sim.setNav(sim, { kind: 'body', id: body.id, x, y })` with the sim body position and shows the toast `startrader.map.nav_set`.
   - From the hub, [Set nav] is hidden.
10. **Legend** (DOM under the canvas; swatch colours set from JS, per G.0.12):
    - political: faction chips with emblems, plus the war list `startrader.map.war {a, b}` from `state.wars`.
    - security: the 0–5 ramp.
    - price: the ramp, the 36-icon commodity grid (`ST.goods.LIST[i].icon`), the buy/sell toggle and the note `startrader.map.price_age`.
11. **Lifecycle:** `hide()` calls `mv.setActive(false)` and `dispose()` calls `mv.dispose()`. The side panel is rebuilt only when the selection changes or on `refresh()`. `opts.accent` comes from `ST.screensG`-style `token(root, '--stt-h-accent')`, using its own copy of the helper, because H does not depend on G.

**Uses.** `ST.mapView.create`, `ST.mapMath.*`, `ST.course.get`, `ST.course.set`, `ST.course.clear`, `ST.course.nextHop`, `ST.course.galaxyPath`, `ST.course.gatePlan`, `ST.galaxy.galaxy`, `ST.galaxy.system`, `ST.galaxy.dockables`, `ST.galaxy.universe`, `ST.routes.distance`, `ST.routes.check`, `ST.routes.plan`, `ST.routes.jumpDays`, `ST.routes.gateOf`, `ST.routes.gateFee`, `ST.diplomacy.ownerOf`, `ST.diplomacy.security`, `ST.diplomacy.traffic`, `ST.world.diplo`, `ST.factions.list`, `ST.factions.get`, `ST.factions.emblem`, `ST.ships.stats`, `ST.goods.get`, `ST.goods.LIST`, `ST.goods.nameKey`, `ST.planetArt.thumb`, `ST.art.draw`, `ST.sim.setNav`.

### Texts

The prefixes are fixed. English goes into `assets/startrader/i18n/en/g.json` (WP-G) and `…/h.json` (WP-H), with keys in introduction order and `{name}` placeholders.

| prefix | owner | examples | approx. keys |
| --- | --- | --- | --- |
| `startrader.yard.*` | G | `title, yours, trade_in, net, buy, confirm_title, confirm_body` ("Buy a {hull} for {price}? Trade-in {tradein}, you pay {net}."), `confirm_cargo, bought` ("Your new {hull} is ready."), `length` ("{m} m"), `no3d, toggle3d, paint, painted, preset_<id>` (6), `paint_a, paint_b, glow, apply, cancel` | 40 |
| `startrader.outfit.*` | G | `slot_<slot>` ("Primary {n}"), `empty, cat_<cat>` (7), `install, remove, replace` ("Replace {old} with {new}? Refund {refund}."), `installed, removed, ammo, buy_ammo, ammo_bought, repair, repaired, refuel, refuelled, fill, fuel_line, no_outfitter, services` | 45 |
| `startrader.cantina.*` | G | `talk, rumours, no_talk, bartender_idle` ("{name} polishes a glass."), `board, active` ("Active {n}"), `take, details, accepted, abandon, abandon_body, abandoned, days_left, risk, reward, cargo, closed, empty_board` | 25 |
| `startrader.admin.*` | G | `title` ("Office of {faction}"), `legal, status, fine, bounty, pay, fine_paid, pay_elsewhere, refused, rep, clan, other_galaxies, bribe, forge, bank, debt, loan, repay, repay_all, interest, insure, insure_note, insured_until, claim, claimed, no_claims, marque, marque_vs, no_war, gate, gate_owned, charter, charter_confirm, talk, band_<band>` (5) | 55 |
| `startrader.status.*` | G | `section_<id>` (6), `ship_value, insured, uninsured, cargo_used, avg_cost, hot, best_sell, here, news_galaxy, more, rank_next, net_worth, notoriety, stat_<career>` (9) | 45 |
| `startrader.comm.*` | G | `you_have, locked, hail_from` | 8 |
| `startrader.end.*` | G | `gameover, victory, cause_unknown, stat_<field>` (12), `load, newgame, title, keep_flying` | 20 |
| `startrader.stat.*` | G (shared, read by F/H/J) | `hp, shield, energy, speed, accel, turn, cargo, hidden, fuel, range, mass, dps, slots, tech` | 14 |
| `startrader.reason.same`, `startrader.reason.generic` | G | only the reason codes G creates itself | 2 |
| `startrader.map.*` | H | `mode_<mode>` (3), `overlay_<name>` (5), `search, paused, close, in_range, lane, out_of_range, no_fuel, no_survey, age` ("{days} d old"), `today, gate_to, gate_pass, gate_fee, route` ("{jumps} jumps, {days} d, fuel {fuel}"), `route_fuel, no_route, plan, set_course, clear_course, course_set, gate_hint, gate_course, other_galaxy, set_nav, nav_set, jump_zone, war, price_age, buy, sell, traffic, security, legend_*, unvisited, visited, hops` | 90 |

The total is about 254 keys for G and about 90 for H.

Consumed but owned elsewhere:
- hull, equipment and commodity names (`nameKey`/`descKey`, WP-A)
- every other `startrader.reason.<code>` (WP-C writes them for its string codes; WP-D reasons are TextRefs with D's own keys)
- `startrader.econ.<id>`, `startrader.gov.<id>`, `startrader.body.<kind>`, `startrader.star.<cls>`, `startrader.shape.<shape>` (WP-B)
- `startrader.legal.<level>` (WP-D)
- rank names (WP-C TextRefs)

The dynamic families (`preset_*`, `cat_*`, `slot_*`, `band_*`, `section_*`, `stat_*`, `mode_*`, `overlay_*`, `legend_*`) are declared in the key tests.

### Tests

`scripts/test-startrader-screens.mjs` (WP-G) loads the core modules and the 8 G files (`screens-shared.js` first) in the vm sandbox without a DOM. It contains these checks:
- `g-load`: every G file loads without a DOM and registers `ST.screensG` and `ST.screens.{shipyard,outfitter,cantina,admin,status,comm,gameover,victory}.create`.
- `g-static`: no `.innerHTML`, `fetch(`, `eval`, `new Function`, `import(`, `http://` or `https://`; every file is below 1 000 lines; every literal class name starts with `stt-`; no call to `ST.music`.
- `g-css`: every selector starts with `.stt-app`; no `rgb(`, `hsl(` or named colours; hex only as values of `--stt-g-*` declarations inside the single `.stt-app .stt-g` rule; no `--stt-` declaration outside that rule except `--stt-g-*`; every transition and animation sits inside a reduced-motion media block.
- `g-keys`: every literal `'startrader.'` key in the G files exists in `en/g.json` or matches a declared foreign or dynamic prefix; every key in `g.json` is used.
- `g-reason`: `reasonText` handles a string code with a key, a string code without a key (generic), a TextRef (via `ctx.text`), a TextRef whose key is missing (generic), and null (generic).
- `g-result`: with stub `ctx`, success calls `toast(…, 'good')`, `changed(tag)` and `sfx.play(okSfx)`; failure calls `toast(…, 'warn')` and `sfx.play('ui.error')`.
- `g-specmax`: `specMax` equals the per-stat maximum of `ST.hulls.LIST`, and every `frac` is in 0..1.
- `yard-model`: the current hull is row 0 with reason `'same'`, the other rows are sorted by price, `tradeIn === ST.ships.value(ship)` and `net === price − tradeIn`.
- `yard-livery`: `previewLivery` returns the player livery for the current hull, and `defaultLivery` for other hulls or a null livery.
- `yard-swatches`: 20 + 8 unique valid `#rrggbb` swatches and 4 presets.
- `outfit-slots`: the slot rows equal the sum of the hull slots for all 14 hulls.
- `outfit-category`: every utility item id maps to one of defence, drive, cargo or systems.
- `outfit-markers-fallback`: the generated markers lie inside the sprite box and are pairwise at least 22 px apart for all hulls.
- `outfit-delta`: on a sparrow, `shield_1` in a free utility slot gives a positive shield delta, and removing it gives a negative one.
- `outfit-ammocap`: `ammoCap` = `weapon.ammo` × the number of mounts.
- `outfit-fill`: the `fillUnits` cases full tank → 0, limited by credits, limited by capacity, price 0 guarded.
- `cantina-room`: the government and economy mapping cases, including `ECONOMY_PIRATE` and `ECONOMY_FRONTIER`.
- `cantina-bartender`: deterministic per dock, and always a `b-*` char.
- `cantina-topics`: `TOPICS` ids are exactly `['greet', 'rumour']`.
- `cantina-card`: with a stub `describe` returning a MissionView, `card` maps title/brief/dest/daysLeft/risk, clamps `riskPips` to 0..5, and takes `reward` from the mission.
- `admin-band`: the `repBand` values at −60, −59, −20, −19, 19, 20, 59 and 60.
- `admin-marque`: only enemies at war are listed (synthetic DiploState).
- `admin-legal`: the owner is always first and only the owner's fine is payable.
- `status-manifest`: the avg rounding, the hot flag, `legality` null in space, and the category-then-id order.
- `comm-reveal`: the `revealCount` values at 0, 25 and 1 000 ms, capped at len.
- `comm-keys`: keys 1–6 map only to enabled existing choices; Escape maps to the first enabled cancel choice; other keys return null.
- `end-model`: the stats order and keys follow the `ST.world.summary` fields; `art` and `titleKey` per kind; `gameover.model` and `victory.model` agree with `endModel`.

`scripts/test-startrader-map.mjs` (WP-H) loads the core modules (including `course.js` through the kit's CORE list), `map-math.js`, `map-view.js`, `map-view-system.js` and `screens-map.js`. It contains these checks:
- `h-load`: the four H presentation files load without a DOM, and `ST.mapView.create`, `ST.mapViewModes.system`, `ST.mapViewModes.universe` and `ST.screens.map.create` exist.
- `h-static`: as `g-static`, on the H files, including `course.js`; every file is below 1 000 lines; `course.js` and `map-math.js` contain no `document` or `window`.
- `h-css`: as `g-css`, with `--stt-h-*` and `.stt-app .stt-h`.
- `h-keys`: checked against `en/h.json`.
- `map-fit`: `fit` centres the bounds, and `z0` fits the tighter axis.
- `map-roundtrip`: `toWorld(toScreen(p)) ≈ p` (< 1e-6) in all 3 modes.
- `map-zoomat`: the point under the cursor stays fixed, and zoom is clamped to `ZOOM`.
- `map-pick`: the nearest point within 12 px, −1 outside, the lower index on ties.
- `map-reach`: `fuelReach = fuel / fuelRate`.
- `map-security-ramp`: the 6 colours in order.
- `map-pricecell`: the minimum buy and maximum sell across dockables, the colour endpoints at ratio 0.6 and 1.6, and alpha 1 → 0.35 over 60 days.
- `map-search`: prefix, case-insensitive, at most 8 results, no duplicate systems.
- `course-galaxypath`: deterministic, reaches all 64 galaxies from g 0, and gives `[g]` for the same galaxy.
- `course-set`: rejects a path that does not start at `loc.s` and a foreign g; `nextHop` returns `path[1]`; `clear` gives null.
- `course-step`: covers onroute, arrived (clears), off-course (replanned), unreachable (lost, clears), the gate hop at the end of the path, and arrival in `toG`.
- `course-sanitize`: valid input is kept; bad g, an empty path, non-integer entries and a toG of 64 give null.
- `course-json`: `world.course` survives `ST.save.export` → `import` unchanged, and a corrupt course imports as null.
- `course-alias`: `ST.mapMath.nextHop(world)` deep-equals `ST.course.nextHop(world)`.

### Risks

- The return shapes of other WPs are assumed here: StockRow, ShipStats, Convo, MissionView, `law.status`, `routes.check`/`plan`, `world.summary` and `prices`. If Parts B–D differ, the screens break without an error. Mitigation: the Requests below and a coordinator integration test.
- `world.course` requires a World shape change and save support in WP-C. Until that lands, a course is lost on reload; `course-json` fails loudly.
- Mirror and axis mistakes between the outfitter markers and the 3D hardpoints. Mitigation: WP-I owns the projection (`shipArt.hardpoints`), and G never projects model coordinates.
- Two WebGL contexts (the turntable and the flight `view3d`) can exhaust contexts on weak GPUs. Mitigation: the turntable is created on demand and disposed on hide, and WP-F disposes `view3d` while docked.
- Map canvas cost on large windows at DPR 2. Mitigation: the haze is cached offscreen, painting is on demand, and the dash is capped at 20 fps and switched off under reduced motion.
- Text volume (about 344 keys × 16 locales). The dynamic key families must stay declared in the key tests, or the unused and missing checks give false failures.

### API additions

- `Screen.key(ev) → boolean` (optional on every screen): hotkeys forwarded by the flow (comm 1–6, map navigation, outfitter keys).
- `ST.screensG` {result, reasonText, canvas, SPEC, specMax, specs, repBand, drawEmblem, drawIcon, ageDays, token} in the new file `screens-shared.js`: shared WP-G helpers, moved out of the shipyard file for size.
- `ST.screens.shipyard.model / previewLivery / SWATCHES / GLOWS / PRESETS`: pure view model and paint data, for tests.
- `ST.screens.outfitter.model / category / markers / delta / ammoCap / fillUnits`: pure fitting logic, for tests.
- `ST.screens.cantina.room / bartender / TOPICS / card / cards / activeCards`: pure models. Drink-for-rumour stays in WP-D's port tree.
- `ST.screens.gameover`, `ST.screens.victory` and `ST.screens.endModel`: two flow screen names that share one implementation, replacing `end`.
- `ST.screens.admin.model`, `ST.screens.status.manifest / SECTIONS`, `ST.screens.comm.revealCount / choiceForKey`: pure models.
- `ST.screens.map.panel / tooltip / search`: pure side-panel, tooltip and search models.
- `ST.course` {get, set, clear, nextHop, step, galaxyPath, gatePlan, sanitize} in the new core file `course.js` (H): the single owner of `world.course`, usable by core (E), flow (F), HUD (J) and map.
- `ST.mapMath` {fit, toScreen, toWorld, zoomAt, pick, ZOOM, STAR_PX, STANCE, securityColor, economyColor, priceCell, reach, nextHop} in the new file `map-math.js`: pure map maths. `nextHop` is a forwarding alias for DOM callers.
- `ST.mapViewModes.system / universe` in the new file `map-view-system.js`: split out of `map-view.js` to stay below 1 000 lines.
- `MapView.key / setActive / setSim / state` (extending `ST.mapView.create`'s return value): keys, rAF control, the space context and session memory. `setRoute` draws only a planned route, while the set course comes from `ST.course`.

### Requests to other work packages

- **Coordinator / WP-0:**
  - Loader order:
    - `course.js` between `world.js` and `save.js`.
    - `map-math.js`, `map-view.js` and `map-view-system.js` at position 49.
    - `screens-shared.js` before `screens-shipyard.js`.
  - Add `scripts/test-startrader-screens.mjs` (G) and `scripts/test-startrader-map.mjs` (H) to table 0.5.
  - Add `World.course: Course|null` to 0.8.
- **WP-A:** add `course.js` to the CORE list of `scripts/startrader-test-kit.mjs`, after `world.js` and before `save.js`.
- **WP-C:**
  - `ST.world.create` sets `world.course = null`.
  - `ST.save.export` keeps the course; `import` sets `world.course = ST.course.sanitize(raw.course)`; migration defaults it to null.
  - `shipyardStock`/`outfitterStock` return `StockRow = { id, price, ok, reason }[]` with string codes.
  - `buyShip` charges `price − ST.ships.value(old)`, moves the fittings that fit and sells the rest.
  - `buyItem` refunds a replaced item at `itemSellPrice`.
  - Add `ST.player.itemSellPrice(world, dock, itemId) → int` and `ST.player.prices(world, dock) → PriceList { paint, insurance, gatePass, charter: 25000000, loanMax, interest, bribe }`.
  - `player.insurance` is `{ until, value } | null`.
  - `ranks()` and `world.summary()` use the shapes given here.
  - `economy.bestKnown()` returns `{ dockId, price, day } | null`.
  - `known.prices` uses buy = the price the player pays and sell = the price the player receives.
  - C writes `startrader.reason.<code>` for every code it emits (at least `no_credits` and `no_space`).
- **WP-D:**
  - Document that reasons are TextRefs.
  - Use the `Convo`/`Choice` shapes above, with at most 6 choices. `dialogue.choose` returns the updated convo and accepts `sim = null`.
  - `portTalk(world, dock, role, topic)` accepts port-tree node ids, at least bartender `greet` and `rumour` and official `greet`. It returns `Convo | null`, and the bartender `rumour` node owns the drink price, the daily limit and the rumour flags.
  - The rumour vars consume the first item of C's `ST.events.rumour()` `Rumour[]`.
  - `missions.describe()` returns MissionView with at least the fields G reads (cantina Card comment).
  - `law.status()` returns `{ level, fine, bounty }`, `law.marqueQuote()` returns `{ ok, price, reason }`, and `law.claimBounties()` returns `{ ok, amount, count }`.
  - D writes `startrader.legal.<level>`.
- **WP-F:**
  - Register flow states `gameover` and `victory` (no `end`), `comm` (params `{ convo, sim, onDone }`), `status` (params `{ section, sim }`) and `map`.
  - Provide `actions.isActive()`, `changed(reason)`, `goto`, `back` and `loadSlot`.
  - Drop `FlowState.route` and `actions.setRoute`. The J key uses `ST.course.nextHop(world)`, or the `ST.mapMath.nextHop` alias.
  - Call `ST.course.step(world)` after every `ST.world.enter` and after a load.
  - In T7, wrap `world.land`'s string code as `ST.util.text('startrader.reason.' + code)` before `hud.message`.
  - Forward keys to the top screen's `key(ev)`, and pause the sim while `map`, `status` or `comm` is open from space.
  - Always show the Outfitter tab when docked (tier 0 = services only).
  - Map flow states to Strudel situations as in G.0.10.
  - Add the `.stt-reduced` class on `.stt-app`.
  - Keep `--stt-amber`, `--stt-good`, `--stt-bad` and `--stt-font-display` in F's token table (G/H alias them).
- **WP-B:** `routes.check()` returns `{ ok, fuel, lane, reason }` and `routes.plan()` returns `{ path, jumps, fuel, days } | null` with `path[0] = from`. Also:
  - `factions.emblem()` returns `{ sheet, frame }`.
  - The `GalaxyStub` fields `mx`, `my` and `size` are in 0..1.
  - Publish `ST.galaxy.ECONOMIES`, `ECONOMY_FRONTIER`, `ECONOMY_PIRATE` and `ECONOMY_ROUGH` (frontier + pirate).
  - B writes `startrader.econ.*`, `gov.*`, `body.*`, `star.*` and `shape.*`.
- **WP-I:**
  - `ST.shipArt.hardpoints(hullId, view) → { primary: [px,py][], secondary, turret } | null`, in sprite pixels per 0.9.
  - `shipArt.info()` includes `length`, and `shipArt.draw()` accepts `{ fit: [w, h] }`.
  - `art.draw()` accepts `{ tint }`.
  - `onChange` returns an unsubscribe function.
  - `planetArt.thumb` returns a canvas, and `planetArt.sphere` accepts `{ light: [x, y] }`.
- **WP-K:** `ST.shipViewer.create({ host, hullId, livery, reducedMotion, signal })` returns null without WebGL. `set(hullId, livery)` is cheap, and only one viewer is alive at a time.
- **WP-E / WP-J:**
  - `sim.contacts()` returns items with `{ id, x, y, heading, role, stance }`.
  - `setNav` accepts `{ kind: 'jump', id: s }` and computes the jump point.
  - On launch and on arrival, preset the jump target from `ST.course.nextHop(world)`.
  - Optionally add `ST.sim.bodyAt(body, system, day) → { x, y }`.
- **WP-L:** accept the sound ids of G.0.9, with unknown ids as a no-op. Provide the situations `port`, `win`, `loss` and `tension` in `ST.musicTracks.SITUATIONS`, played through the existing Strudel engine.
- **WP-M:** add both G/H stylesheets to `desktopAppMaterialsExempt` (own retro palette via local `--stt-g-*`/`--stt-h-*` tokens). Include `g.json` and `h.json` in the i18n merge.

### Review notes

- Finding 1 (reason handling): resolved. `reasonText` accepts a string code (→ `startrader.reason.<code>`) or a TextRef (→ `ctx.text`), with a generic fallback. G uses C's `no_credits` code and writes keys only for `same` and `generic`. D's TextRef reasons and F's T7 wrap are listed under Requests. The expected-code lists (`credits`, `drinks`, `limit`, `cargo`, `expired`) are removed.
- Finding 2 (screen names, flow actions, course): resolved.
  - G registers `ST.screens.gameover` and `ST.screens.victory` (shared `endModel`), and the charter goes to `goto('victory')`.
  - G uses `changed(tag)`, `isActive()` (requested from F), `goto('comm', …)` and `back()`, toast tones `good`/`warn`/`info`, and `fmt.num`/`credits`/`date`. Status takes `{ section }`.
  - `ST.course` is the single course owner, and F drops `route`/`setRoute` and calls `ST.course.step` after enter and load.
- Finding 3 (drink-for-rumour and mission shapes): resolved. `buyDrink`, `drinkPrice` and `drinksLeft` are removed, and the bartender opens `portTalk(…, 'bartender', 'greet'|'rumour')`. Cards render D's MissionView fields. The official uses node `greet`, and D is asked to document the rumour vars from C's `Rumour[]`.
- Finding 4 (course helpers in a DOM module): resolved. The pure helpers and `galaxyPath` move to the core `course.js` (H), loaded after `world.js` and before `save.js` and added to the kit CORE list. The state is `world.course`, with `sanitize` for save import. `ST.mapMath.nextHop` is only a forwarding alias for DOM callers.
- Finding 5 (CSS tokens): resolved with the second option. G/H alias F's known tokens (`--stt-amber`, `--stt-good`, `--stt-bad`, `--stt-font-display`) and define their own `--stt-g-*`/`--stt-h-*` palettes in one root rule each. Hex is allowed only there, legend colours are set from JS, and the CSS tests are updated to match.
- Finding 6 (file size): resolved. Map code is split into `map-math.js` (pure), `map-view.js` (renderer, input, galaxy mode) and `map-view-system.js` (system and universe modes), and the course helpers moved to core. `ST.screensG` moved to `screens-shared.js`. The static tests enforce < 1 000 lines per file.

## Part I+J — Art runtime, art build, input, HUD and tactical view (WP-I, WP-J)

This part defines the presentation layer between the simulation (WP-E) and the screens (WP-F/G/H/K). It covers:
- generated-image loading and portraits
- the procedural planet painter, split into a DOM-free pixel core and a DOM canvas layer
- ship sprites recoloured with the livery rule of 0.9
- the art import script
- input, the flight HUD and the 2D tactical view, with its effects split into its own file

Every module here is *dom* except `planet-pixels.js`, which is *core*: it runs in the strict Node `vm` sandbox of 0.1. No module throws when art, a manifest or a sheet is missing.

Shared conventions for this part:
- Version string `VER = encodeURIComponent(root.BUILD_VERSION || root.AURAGO_BUILD_VERSION || 'dev')`. Every image or JSON URL ends in `?v=` + VER.
- Screen space is CSS pixels with y down. Sim space maps to screen as `sx = W/2 + (x − camX)·zoom`, `sy = H/2 − (y − camY)·zoom`.
- A `top` sprite shows the nose pointing up. The canvas rotation for sim heading `h` is `rot = π/2 − h`.
- Sprite geometry follows Part 0.9 exactly. The model origin is the sprite centre `(w/2, h/2)`, and `mpp` is the same on both axes. A model point (x, y, z) in metres maps to sprite pixels like this:
  - top (nose up, model +X = ship's left on screen-left): `px = w/2 − x/mpp`, `py = h/2 − z/mpp`
  - side (nose left, spans length and height): `px = w/2 − z/mpp`, `py = h/2 − y/mpp`
  - hero: no geometry (`mpp` absent)
- `info()` uses view-plane metres: `u` points right on the sprite and `f` points up. For top, `u = −x, f = z`. For side, `u = −z, f = y`.
- **SimEvent fields read by this part** (as published by WP-E). No other fields are read.

  | type | fields read |
  | --- | --- |
  | `shield` | `id`, `state` |
  | `alarm` | `level`, `reason` |
  | `charge` | `state` ∈ `'start'`, `'cancel'`, `'done'` |
  | `kill` | `id`, `killer`, `byPlayer` |
  | `explode` | `id`, `x`, `y`, `size` |
  | `scoop` | `commodity`, `qty`, `x`, `y` |
  | `hit` | `x`, `y` |
  | `jumpin` / `jumpout` | `id`, `x`, `y` |
  | `cruise` | `on`, `blocked` |
  | `crime` | `by`, `byPlayer`, `crime` |
  | `msg` | `text`, `tone` |

  - Beams are not Shots. They are read from `mount.beam` on the firing ent.
  - Engine thrust is read from `ent.ctl.thrust`.
  - The jump clearance is `ST.sim.C.JUMP_CLEAR`.
  - Docking and jump refusals are never events. Flow passes the results of `requestDock` and `requestJump` to `ST.hud.refusal`.
- **Last-seen cache.** HUD and view2d each keep a module-local `Map` `id → { hull, name, radius, x, y, seen }`, refreshed from `sim.ents` on every `update`/`render`. Entries are dropped 5 000 ms after they were last seen. Events about ents that have already been removed (`kill`, `explode`, `jumpout`) resolve hull, name and radius through this cache.

### ST.art (`art.js`)

**Purpose.** Loads `ui/img/startrader/atlas.json` and lazily decodes the WebP sheets it lists. It draws trimmed frames with fallbacks, notifies listeners when a sheet arrives, and keeps decoded memory bounded by an LRU. It also publishes the fixed fx frame indices.

**Public API**
```js
ST.art = {
  load(signal) → Promise<boolean>,      // fetch + validate atlas; never rejects; true = atlas usable
  ready() → boolean,                    // atlas loaded and valid
  sheet(id) → SheetInfo | null,         // metadata only, does NOT start a load
  frame(sheetId, index) → Frame | null, // [sx, sy, sw, sh, ox, oy]
  draw(ctx, sheetId, index, x, y, w, h, opts) → boolean,  // true = real art drawn
  image(id) → HTMLImageElement | null,  // decoded image or null; starts the lazy load
  url(id) → string | null,              // '/img/startrader/<file>?v=<VER>' (for <img>/CSS), null if unknown
  onChange(fn) → unsubscribe(),         // fn(id): id = sheet id or '*atlas'
  dispose() → void,                     // session ref-count release
  prefetch(ids) → void,                 // ADDITION: low-priority loads
  stats() → { sheets, ready, loading, errors, decodedBytes, evictions },   // ADDITION
  FX                                    // ADDITION: frozen frame map, see rule 13
};
SheetInfo = { id, file, w, h, cols, rows, cw, ch, kind, frames: Frame[], state }
//  kind: 'char'|'icon'|'emblem'|'fx'|'port'|'room'|'event'|'key'|'logo'
//  state: 'idle'|'queued'|'loading'|'ready'|'error'
Frame = [sx, sy, sw, sh, ox, oy]   // trimmed rect in sheet px; ox, oy = offset of the rect inside its cell
DrawOpts = { fit: 'cell'|'contain'|'cover' = 'cell', alpha: 1, flipX: false, rot: 0 /* about the cell centre */,
             tint: '#rrggbb' | null, tintMode: 'multiply' = 'multiply', fallback: 'auto'|'none' = 'auto',
             smoothing: true }
```

**Rules**
1. The atlas URL is `'/img/startrader/atlas.json?v=' + VER`, fetched with `{ signal, credentials: 'same-origin' }`.
   - The atlas counts as absent when the response text is longer than 524 288 chars, or when `json.version !== 1`.
   - `load` resolves `false` on every failure: network error, non-2xx status, bad JSON, abort.
2. Concurrent `load` calls share one promise. After a failure, the next call retries.
   - Each `load` call, successful or failed, increments a session counter. `dispose()` decrements it.
   - At 0, `dispose()` tears everything down:
     - aborts in-flight loads
     - clears listeners
     - drops all images
     - calls `ST.shipArt.clear()` and `ST.planetArt.clear()`
3. Validation is per sheet. An invalid sheet is dropped with one `console.warn` and the others stay. A sheet is valid when all of these hold:
   - id matches `/^[a-z0-9-]+$/` and file matches `/^[a-z0-9-]+\.webp$/`
   - `w, h, cols, rows, cw, ch` are positive integers with `cols·cw === w` and `rows·ch === h`
   - `frames.length === cols·rows`
   - every frame has 6 integers with `0 ≤ ox`, `ox + sw ≤ cw`, `0 ≤ oy`, `oy + sh ≤ ch`, `sx = col·cw + ox` and `sy = row·ch + oy`
4. Every sheet is lazy.
   - A load starts on the first `image(id)`, `draw(...)` or `prefetch([id])`.
   - The image is `new Image()` with `src = '/img/startrader/' + file + '?v=' + VER`, then `img.decode()` if available, else `onload`.
   - At most 4 loads run at once. Queue order: on-demand loads FIFO first, then prefetches FIFO.
5. A failed image goes to state `'error'`.
   - The next use retries only after 10 s, with at most 3 attempts per session.
   - Meanwhile `draw` returns `false` and draws the fallback.
6. `onChange` notifications are coalesced to at most one callback per id per animation frame (`requestAnimationFrame`, else `setTimeout(16)`).
   - `'*atlas'` fires once, when the atlas becomes ready.
   - A listener that throws is caught and logged, and the other listeners still run.
7. Decoded-memory LRU.
   - The cost of a sheet is `w·h·4` bytes. The budget is `MAX_DECODED = 134 217 728` (128 MiB).
   - Every `image` and `draw` call sets `lastUse = performance.now()`.
   - When a decode completes and the total is over budget, the least recently used ready sheets are dropped until it fits. Sheets used in the last 1 500 ms are never dropped.
   - A dropped sheet goes back to `'idle'` and reloads on its next use.
8. Drawing. `x, y, w, h` is the destination of the whole cell.
   - `'cell'` stretches the cell to fill the destination.
   - `'contain'` keeps the aspect and centres the cell.
   - `'cover'` keeps the aspect and clips the overflow to `w×h`.
   - The trimmed rect is drawn at `x' + ox·k`, `y' + oy·k`, size `sw·k × sh·k`, where `k` is the cell-to-destination scale.
9. Tint (`'multiply'`).
   - The frame is rendered into an offscreen canvas of the destination size (rounded, clamped to 1–1024 px).
   - The tint is filled with `'multiply'`, then `'destination-in'` with the frame restores the alpha.
   - Results are cached by `sheet|index|tint|w|h` in a FIFO of 64. Emblems always go through this path.
10. Fallbacks for `fallback: 'auto'`. `draw` never throws, even with an unknown id or a `ctx` that lacks methods.
    - `char`, `fx`, `logo` and unknown kinds: nothing is drawn.
    - `icon` and `emblem`: a rounded rect inset 8 % with radius 12 % of `min(w, h)`, stroke `rgba(255,255,255,0.22)` 1 px, fill `rgba(255,255,255,0.05)`, and a centred dot of radius 6 %.
    - Opaque kinds (`port`, `room`, `event`, `key`): a vertical gradient `#1a1430 → #3a2448 → #6a3a3a`.
11. `url(id)` returns `null` until the atlas is ready. Screens show their CSS fallback meanwhile and re-render on `'*atlas'`.
12. The only `fetch(` in this module is the atlas fetch.
13. `ST.art.FX` is the binding fx frame map shared by J and K. It is `Object.freeze`d:
    ```js
    { particles: 'fx-particles', debris: 'fx-debris', small: 'fx-explosion-a', large: 'fx-explosion-b',
      spark: 0, streak: 1, glow: 2, shieldArc: 3, impact: 4, smokeA: 5, smokeB: 6, warp: 7, flare: 8,
      explosionFrames: 16, debrisFrames: 9 }
    ```

**Uses:** within WP-I only: `ST.shipArt.clear`, `ST.planetArt.clear`.

### ST.portraits (`portraits.js`)

**Purpose.** Character busts from the `char-<charId>` sheets, either as DOM elements (comm, market, cantina) or as stateless canvas draws. Supports mood switching, a talk flap and a CSS breathing bob, and falls back to a species silhouette.

**Public API**
```js
ST.portraits = {
  MOODS: ['neutral', 'talk', 'pleased', 'annoyed'],   // ADDITION; index = frame
  create(opts) → Portrait,
  draw(ctx, charId, mood, x, y, h) → boolean          // x = centre x, y = bottom (baseline), square h×h; true = real art
};
PortraitOpts = { charId, mood: 0..3 | MoodName = 0, framing: 'bust'|'head'|'thumb'|'card' = 'bust',
                 size: px = 280, mirror: false, species: speciesId | null, role: role | null,
                 reducedMotion: () => boolean, label: string | null /* aria-label, already localised */ }
Portrait = { root: HTMLElement, setChar(charId, species?), setMood(mood), talk(arg), resize(px), dispose() }
//  talk(ms > 0) talk for ms; talk(true) until talk(false); talk(0|false) stop
```

**Rules**
1. DOM: a `div.stt-portrait[data-framing][data-mood][data-fallback]` containing one `canvas.stt-portrait-canvas`.
   - The backing size is `px·min(2, devicePixelRatio)`. The CSS size is `px × px`; cells are square.
2. Frame index = mood index. `R` is the trimmed rect of frame 0 (neutral). By framing:
   - `bust`: the full cell with `fit 'contain'`.
   - `head`: a square crop with side `0.64·R.h`, centred horizontally on `R` with its top at `R.y`.
   - `thumb`: the `head` crop clipped to a circle.
   - `card`: `bust`, then a `destination-out` gradient over the bottom 14 %.
   - `mirror` flips the result horizontally.
3. Talking alternates frame 1 with the base mood frame (0, 2 or 3).
   - Each step is 150 ms, and the current frame is held with probability 0.25 (`Math.random`, visual only).
   - When talking ends, the base frame comes back.
   - With reduced motion, frame 1 stays on for the whole talk.
   - The step chain uses `setTimeout`. `dispose` clears it.
4. Breathing is CSS only (`desktop-app-startrader-flight.css`).
   - `stt-breathe`: 3.6 s ease-in-out infinite on `.stt-portrait-canvas`, `translateY(0 → −0.6%)`, `scaleY(1 → 1.006)`, `transform-origin: 50% 100%`.
   - It runs only inside `@media (prefers-reduced-motion: no-preference)` under `.stt-app:not(.stt-reduced)`, and never for `thumb`.
   - There is no blink.
5. Each Portrait subscribes to `ST.art.onChange` and redraws for `'char-' + charId` or `'*atlas'`. It unsubscribes in `dispose`.
6. Fallback silhouette, used while the sheet is missing, loading or in error. It sets `data-fallback="1"`.
   - Background: a radial gradient `#2a2140 → #120e1c`. Head and shoulders are a path in the species tint:

     | species | tint | shape cue |
     | --- | --- | --- |
     | human | #c89f84 | oval head |
     | saurid | #6f9a5a | long snout, dorsal crest |
     | aveni | #c8a04a | beak, feather crest |
     | chitari | #7a8a4a | antennae, mandibles, wide eyes |
     | ossari | #b8b0a0 | domed skull, bony ridges |
     | myrr | #6a7ab8 | tentacled lower face |
     | vitrae | #9fd0e0 | faceted crystal head |
     | synth | #9aa0a8 | box head, visor line |
     | gorr | #8a6a5a | massive brow, tusks |
     | pell | #b08a6a | round furry head, large ears |

   - A role stripe covers the bottom 6 %: merchant #d9a441, pirate #c8443a, police #4a7fd0, navy #8a96a8, others #6a6a78.
   - In the talk mood the mouth line is drawn open.
   - Species comes from `opts.species`, else `ST.species.CHARACTERS[charId].species`, else `'human'`.
7. `draw()` is stateless. It calls `ST.art.draw(ctx, 'char-' + id, mood, x − h/2, y − h, h, h)` and paints the silhouette when that returns `false`.

**Uses:** `ST.art.draw`, `ST.art.frame`, `ST.art.sheet`, `ST.art.onChange` (WP-I); `ST.species.CHARACTERS`, `ST.species.BY_ID` (WP-A).

### ST.planetPixels (`planet-pixels.js`, *core*, new file)

**Purpose.** The deterministic, DOM-free planet painter. From `body.seed` and `body.kind` it builds the equirectangular map, the emissive and cloud layers, plus ring, tilt, atmosphere and mean colour. It can work in row slices. It is the Node test target. It uses no timers, no `performance`, no `Math.random` and no DOM.

**Public API**
```js
ST.planetPixels = {
  KINDS: ['terran','ocean','desert','jungle','ice','tundra','lava','barren','toxic','gasgiant','city','asteroid','station'],
  SIZES: [256, 512, 1024],
  ATMO: { [kind]: '#rrggbb' | null },
  snap(size) → 256 | 512 | 1024,            // nearest; non-numbers → 512
  key(body, size) → string,                 // body.id + '|' + kind + '|' + seed + '|' + snap(size)
  pixels(body, size) → Pixels | null,       // full run, synchronous; null for 'station' or a bad body
  job(body, size) → PixelJob | null,        // same output, row-sliced
  starColor(cls) → '#rrggbb'
};
Pixels   = { w, h, map: Uint8Array /* RGBA, A=255 */, emissive: Uint8Array | null /* RGBA, A=255, black = none */,
             clouds: Uint8Array | null /* RGBA */, ring: { inner, outer, color } | null, tilt,
             atmo: '#rrggbb' | null, mean: '#rrggbb' }
//  w = size, h = size/2; ring.inner/outer: multiples of the body radius; tilt: axial tilt radians (also ring plane)
PixelJob = { key, w, h, done: number /* rows finished */, step(maxRows) → boolean /* true = finished */,
             result() → Pixels | null /* null until finished */ }
```

**Rules**
1. All randomness comes from `ST.rng.stream(body.seed, 'planet', body.kind)`.
   - The stream is consumed in a fixed order: permutation, warp offsets, craters, storms, ring, tilt.
   - The crater list and the storm list are drawn up front in `job()`, so the result does not depend on how the rows are sliced.
   - `pixels(b, s)` equals a `job(b, s)` stepped in any row chunks, byte for byte.
2. Noise is 3D simplex with a permutation table (`Uint8Array(512)`) shuffled by the stream.
   - `fbm(p, oct) = Σ_{i<oct} 0.5^i · simplex(p·f0·2^i)`, normalised to [0, 1].
   - `ridged(p) = 1 − |simplex(p)|`.
   - Arrays are `Uint8Array` with manual clamping (`v < 0 ? 0 : v > 255 ? 255 : v | 0`), because `Uint8ClampedArray` is not in the core sandbox.
3. Pixel `(i, j)` samples the unit sphere, so the map is seamless in longitude and has no pole pinch:
   - `lon = (i + 0.5)/w·2π − π`
   - `lat = π/2 − (j + 0.5)/h·π`
   - `p = (cos lat·cos lon, sin lat, cos lat·sin lon)`
4. Elevation.
   - `e = fbm(p + warp, oct)`, with `warp = 0.25·(fbm(p·1.7 + 11), fbm(p·1.7 + 23), fbm(p·1.7 + 37))`.
   - Land is where `e > sea`. Colour is a piecewise-linear lookup in the kind's stops.
   - Ice caps cover `|lat| > capLat − 0.08·fbm(p·4)` (radians) and are coloured `#eef3f8`.
5. Recipes:

| kind | f0 | oct | sea | stops (water deep→shallow; land low→high) | capLat° | clouds | emissive | craters |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| terran | 1.6 | 6 | 0.52 | #0d2a5c,#1f5fa8; #c9b77d,#4f7f3a,#6b6a3a,#8b7d6b, snow #f2f4f8 > 0.86 | 64 | 0.45 | city lights if `dock.pop ≥ 5` | 0 |
| ocean | 1.3 | 5 | 0.70 | #082247,#1b6bb0; #c8b98a,#3f7a4a,#5f7f50 | 68 | 0.55 | city lights if `dock.pop ≥ 5` | 0 |
| desert | 1.8 | 6 | — | #a4632e,#c98a4b,#e3b47a,#f0d29a, rock #8a5a3a > 0.8 | 80 | 0.08 | city lights if `dock.pop ≥ 6` | 20 |
| jungle | 2.2 | 6 | 0.42 | #0f3d4a,#1d6f6a; #1e5a2a,#2f7a33,#4c8f3a,#5d6b3a | 76 | 0.62 | city lights if `dock.pop ≥ 6` | 0 |
| ice | 2.0 | 6 | — | #9fc0d8,#c4d8e8,#dfe9f2; crevasses (ridged > 0.93) #6f93b0 | — | 0.22 | — | 24 |
| tundra | 1.9 | 6 | 0.38 | #1a3550,#2c5878; #6d6a58,#8a8670,#a7a48c, snow #e8eef2 > 0.72 | 50 | 0.35 | city lights if `dock.pop ≥ 6` | 10 |
| lava | 2.4 | 6 | — | #1c1412,#2b1d18,#3d2a22 | — | 0.18 ash #3a3330 | cracks + lakes | 0 |
| barren | 2.6 | 5 | — | #5a5550,#77716a,#96908a,#b5afa6 | — | 0 | — | 140 |
| toxic | 1.7 | 6 | 0.50 | #5a6b12,#8fa21e; #6b5a2a,#8a7a3a,#a8964a | — | 0.82 tint #d8e070 | — | 0 |
| gasgiant | 1.0 | 4 | — | bands (rule 7) | — | null | — | 0 |
| city | 2.8 | 5 | 0.40 | #10223a,#1c3a5a; urban #4a4658,#5d5870,#77708a | 64 | 0.30 smog #9a8f86 | 70 % of land lit | 0 |
| asteroid | 3.2 | 5 | — | #3d3a36,#57524c,#7a756e | — | 0 | — | 200 |
| station | — | — | — | returns null (drawn as a prop) | — | — | — | — |

6. Craters.
   - N craters at uniform sphere positions, each with radius `0.012 + 0.09·u³` in sphere-angle units.
   - Each adds a bowl `−0.12·(1 − d²)` and a rim `+0.05` at `d ∈ [0.9, 1.1]` to `e`.
   - Shading darkens or lightens by ±18 % from the finite difference of `e` toward the upper left.
7. Gas giants.
   - `bands = rng.irange(6, 14)`, `amp = rng.range(0.08, 0.22)·10`, `v = sin(lat·bands + 0.35·fbm(p·3)·amp)`.
   - The colour is a lookup of `(v + 1)/2` in palette `rng.int(6)`:
     1. ochre #c99a5b,#e8d3a8,#9a5a32,#f2e6c8,#7a4a2a
     2. teal #3f8a96,#a8dce0,#22585f,#d8f0f0,#5aa8b0
     3. violet #6a4a8a,#c8a0c8,#3e2a5a,#e8c8d8,#8a6aa8
     4. amber #c87a2a,#f0c070,#7a4220,#f8e0a0,#a85a28
     5. mint #4a9a7a,#b8e8c8,#2a6a5a,#e0f8e8,#7ac8a0
     6. grey-gold #8a8478,#d8c890,#5a554c,#f0e8c8,#a89a70
   - `rng.irange(0, 2)` storm ovals, each with radius 4–9 % of `w`, swirl-warped and lightened +25 %.
   - `clouds = null`. `atmo` = the palette's 2nd stop.
8. Clouds, for coverage `c > 0`.
   - `a = smoothstep(1 − c − 0.1, 1 − c + 0.15, fbm(p' ·2.4 + warp·2, 5))`, where `p' = (p.x, p.y·1.6, p.z)`.
   - The colour is white, or the kind's tint. Alpha is `a·235`.
9. Emissive layer.
   - **Lava cracks:** where `ridged(p·3.1) > 0.945`. **Lava lakes:** where `e < 0.30`. Both ramp `#ff5a14 → #ffd27a` with `(ridged − 0.945)/0.055`.
   - **City lights:** land pixels where `simplex(p·64) > 0.35`, density `pop/9` (city kind: 0.7). Colour `#ffcf7a` (city kind: 25 % `#9fd8ff`), brightness 0.4–1.0.
   - Every other kind: `null`.
10. Ring, tilt and atmosphere.
    - `ring = body.rings ? { inner: 1.35, outer: rng.range(1.9, 2.5), color: shadeHex(atmo, −0.2) or '#cbbf9f' } : null`.
    - `tilt = rng.range(−0.35, 0.35)`.
    - `ATMO`: terran #7fb4ff, ocean #6fb0ff, desert #ffc48a, jungle #9fe0a0, ice #cfe8ff, tundra #b8cce0, lava #ff7a3a, toxic #cddc5a, city #c0a8ff. barren, asteroid and station have `null`.
11. `mean` is the average colour of the map, sampled every 8th pixel.
12. `starColor(cls)` is case-insensitive:
    - O #9bb0ff, B #aabfff, A #cad7ff, F #f8f7ff, G #fff4ea, K #ffd2a1, M #ffad51
    - `wd` / `white_dwarf` #e8f0ff; `ns` / `neutron` #b8e6ff
    - anything else #fff4ea
13. A body without a finite `seed` or with an unknown kind returns `null`. Nothing here throws.
14. The file stays below 700 lines: noise, recipes, layers, job.

**Uses:** `ST.rng.stream`, `ST.util.shadeHex`, `ST.util.rgb`, `ST.util.hex` (WP-A). Body shape from 0.7.

### ST.planetArt (`planet-art.js`)

**Purpose.** The DOM side of the planet painter. It caches `ST.planetPixels` output in an LRU, turns it into canvases, schedules time-sliced generation, renders lit, limb-darkened 2D spheres and thumbs, and notifies listeners. The 3D view uses the same textures, so both views show the same planet.

**Public API**
```js
ST.planetArt = {
  texture(body, size) → Texture | null,             // sync; computes if not cached; null for 'station'
  sphere(ctx, body, x, y, r, opts) → boolean,        // true = textured sphere drawn (false = fallback disc)
  thumb(body, px) → HTMLCanvasElement,               // px×px sphere, light from upper left, cached
  starColor(cls) → '#rrggbb',                        // = ST.planetPixels.starColor
  pixels(body, size) → Pixels | null,                // ADDITION: cached ST.planetPixels.pixels
  request(body, size, signal) → Promise<Texture|null>,   // ADDITION: time-sliced generation
  onChange(fn) → unsubscribe(),                      // ADDITION: fn(bodyId) when a texture/sphere finished
  clear() → void                                     // ADDITION: drop all caches, cancel jobs
};
Texture = { map: Canvas /* size×size/2 RGB */, emissive: Canvas | null /* RGB on black, additive */,
            clouds: Canvas | null /* RGBA */, ring: { inner, outer, color } | null, tilt, atmo, mean }
SphereOpts = { light: radians /* screen direction planet→light, canvas coords */, rot: 0 /* longitude offset */,
               night: true, atmosphere: true, ring: true, sync: false }
```

**Rules**
1. Sizes go through `ST.planetPixels.snap`.
   - The default is 512 for 2D and for 3D low/medium. 1024 is for 3D high/ultra only.
2. Pixel cache.
   - One LRU keyed by `ST.planetPixels.key`, capped at 24 MiB of typed arrays. A 512 entry is about 1.5 MiB; a 1024 entry with all layers is about 6 MiB.
   - Canvases are built lazily from cached pixels with `putImageData` (`new ImageData(new Uint8ClampedArray(buf.buffer), w, h)`). They use `OffscreenCanvas`, else `document.createElement('canvas')`.
   - Texture canvases live and die with their pixel entry.
3. `request()`.
   - It drives a `PixelJob` with `step(8)` calls until 4 ms (`performance.now()`) are used per slice, then yields with `setTimeout(0)`.
   - One job runs at a time, FIFO. Duplicate keys share one promise.
   - `signal` abort removes a queued job, or stops the running one, and resolves `null`.
   - It fires `onChange(body.id)` when the job is done.
4. `texture()` is synchronous (about 60 ms at 512).
   - Screens and views call `request()` on entry, and `texture()` only after `onChange` or a resolved request.
5. `sphere()` never generates pixels synchronously. Without cached pixels it calls `request(body, 512)` and draws the fallback disc (rule 8).
   - Rendered spheres are cached by `body.id|d|lightQ|rotQ|night`:
     - `d` = the smallest of [32, 48, 64, 96, 128, 192, 256, 384, 512, 768] that is ≥ 2r. Above 768, the 768 render is drawn scaled.
     - `lightQ = round(light/(2π)·64) mod 64`, `rotQ = round(rot/(2π)·128) mod 128`.
   - Cache cap: 32 entries or 40 MiB, LRU.
   - Renders with `d ≤ 256` (or `opts.sync`) happen immediately. Larger ones are queued and sliced (at most 4 ms each, one job at a time). Meanwhile the next smaller cached `d` is drawn scaled up, else the fallback disc. `onChange(body.id)` fires when the render is done.
6. Sphere shading, per pixel inside the disc.
   - Normal `n = (nx, ny, √(1 − nx² − ny²))`, rotated by `tilt` about the view axis.
   - `lon = atan2(nx', nz') + rot`, `lat = asin(−ny')`. Sampling is nearest when `d ≤ w/4`, else bilinear.
   - `L = normalize(cos light, sin light, 0.35)`.
   - `lit = smoothstep(−0.05, 0.12, n·L)`, `diffuse = 0.06 + 0.94·max(0, n·L)`, `limb = 0.55 + 0.45·√nz`.
   - Colour = `map·diffuse·limb`. Clouds are composited with the same lighting. With `night`, `+ emissive·(1 − lit)`; lava adds `emissive·0.6` on the lit side as well.
   - Atmosphere rim (when `atmo` and `atmosphere`): from r to 1.06r, alpha `(1 − t)²·(0.12 + 0.43·lit_rim)`.
   - Ring (when `ring` and `body.rings`):
     - An ellipse with axis ratio `0.32 + 0.2·|tilt|`, rotated by `tilt`.
     - 48 bands with alpha 0.25–0.7, drawn from a visual stream `ST.rng.stream(body.seed, 'ring')`.
     - The back half is drawn before the sphere and the front half after.
7. `thumb(body, px)` uses light `−3π/4` and `rot 0`, cached by `id|px`. It shows the fallback until the pixels are ready, then redraws itself and fires `onChange`.
8. Fallback disc: a radial gradient from `mean` lightened 20 % toward the light to `mean` darkened 70 % on the far side, plus the rim. `sphere` then returns `false`.
   - Without pixels, `mean` is the first land stop of the kind's recipe, read from `ST.planetPixels.ATMO`, or `#777777`.
9. `clear()` cancels all jobs (their promises resolve `null`) and empties every cache. It does not remove listeners.
10. The file stays below 700 lines.

**Uses:** `ST.planetPixels.*` (WP-I); `ST.rng.stream`, `ST.util.mixHex`, `ST.util.shadeHex` (WP-A).

### ST.shipArt (`ship-art.js`)

**Purpose.** Ship pictures rendered from the Blender models (colour WebP plus mask WebP per hull and view: `top`, `side`, `hero`). They are recoloured with the livery rule of 0.9, which this module implements once for both 2D and 3D. Results are cached on offscreen canvases and drawn rotated and scaled. A generated silhouette stands in when art is missing.

**Public API**
```js
ST.shipArt = {
  sprite(hullId, view, livery) → HTMLCanvasElement,     // always a canvas (real or silhouette)
  draw(ctx, hullId, view, livery, x, y, opts) → boolean, // true = real art
  info(hullId, view) → SpriteInfo,
  onChange(fn) → unsubscribe(),                          // fn(hullId | '*manifest')
  recolour(pixels, mask, paints, livery) → pixels,       // ADDITION (named in 0.9): the single livery rule
  clear() → void                                         // ADDITION
};
DrawOpts = { rot: 0 /* canvas radians */, length: px | null /* drawn model length */, scale: px per metre | null,
             alpha: 1, flash: 0..1 /* white additive overlay */, smoothing: true }
SpriteInfo = { w, h, mpp /* null for hero */, cx, cy /* = w/2, h/2 */, length, width, fallback: boolean,
               pending: boolean,
               hardpoints: { primary: [u, f][], secondary: [u, f][], turret: [u, f][] } | null,  // metres
               engines: [u, f, r][] | null }      // null for 'hero' and the silhouette
//  recolour: pixels, mask: Uint8ClampedArray | Uint8Array RGBA of equal length; paints: manifest paints[];
//            livery: { a, b, glow } | null → NEW array of the type of `pixels`; inputs are never mutated
```

**Rules**
1. The manifest is `ST.models.manifest()`, read on every call. This module never fetches the manifest.
   - When the manifest changes from `null` to an object, the silhouettes are dropped and `onChange('*manifest')` fires.
2. Sprite URLs are `'/img/startrader/ships/' + sprites[view].file + '?v=' + VER`, and the same for `sprites[view].mask`. Files must match `/^[a-z0-9-]+\.webp$/`.
   - The colour image and the mask must both load. On failure the silhouette stays, with one retry per session after 15 s.
   - At most 4 image loads run at once.
3. The livery is `livery` if given, else `ST.ships.defaultLivery(hullId)` (which is `null` by default). `null` draws the untouched painting with no recolour job.
4. `recolour` implements Part 0.9 exactly.
   - Per pixel, with HSV in [0, 1], for zone A (`mask.r/255` with `paints[0]` and `livery.a`) and then zone B (`mask.g/255` with `paints[1]` and `livery.b`), when both the paint and the colour exist and the zone weight is > 0:
     - `dh = T.h − P.h`
     - `ks = clamp(T.s/max(P.s, 0.05), 0, 3)`
     - `kv = clamp(T.v/max(P.v, 0.05), 0.35, 1.8)`
     - `c' = hsv2rgb(fract(h + dh), clamp(s·ks, 0, 1), clamp(v·kv, 0, 1))`
     - `pixel = mix(pixel, c', weight)`
   - Alpha is copied. The mask's B channel (glow) is not recoloured.
   - `livery === null`, or arrays of unequal length, return an unchanged copy. `ST.models` calls this function for the 3D textures.
5. Cache.
   - Recoloured sprites are keyed `hull|view|a|b` (with `glow` excluded, since it does not change pixels) in an LRU of 48 entries and at most 64 MiB (`w·h·4` per entry).
   - The untinted colour canvases are kept per `hull|view`, at most 28.
6. Recolour jobs run synchronously, at most 4 per animation frame and at most 6 ms per frame.
   - Overflow requests get the untinted canvas for that frame (`info().pending = true`). They are queued FIFO, processed in a `requestAnimationFrame` callback under the same caps, and fire `onChange(hullId)` when each is done.
7. `draw`.
   - `k = opts.scale ?? (opts.length / L)`, where `L` = manifest `length`, or `2·hull.radius` for the silhouette. When neither option is given, `k = 1/mpp`.
   - The drawn size is `w·mpp·k × h·mpp·k`. The sprite centre `(w/2, h/2)` lands at `(x, y)`, rotated by `rot` about it.
   - For `hero` (no `mpp`), `length` means the drawn width in px.
   - `flash > 0` overdraws with `'lighter'` at alpha `flash` using a cached white silhouette of the sprite.
8. `info()` converts manifest hardpoints `[x, y, z]` and engines `[x, y, z, r]` into `[u, f]` / `[u, f, r]` using the conventions of this part (top `u = −x, f = z`; side `u = −z, f = y`).
   - `width` is the manifest `width`.
   - The silhouette reports `length = 2·radius`, `width = 1.2·radius` and `fallback = true`.
9. Silhouette fallback: deterministic, no randomness.
   - top: 128×128 px with the length over 112 px, so `mpp = 2·radius/112`. side: 160×64 px with the nose left. hero: the top shape rotated 30°, with the lower half 35 % darker.
   - Shapes:
     - `mule`, `packhorse`, `leviathan`, `argosy`: a rectangle with 2–5 cargo segments by size
     - `sparrow`, `wasp`, `corsair`, `stiletto`, `lancer`, `drifter`: a delta
     - `caravel`, `warden`, `marauder`, `bastion`: a long hull with flanks
   - Colours: hull #b9b2a3, stripes in `livery.a`/`livery.b` (default #e0752d / #3a6fb0), engine dots in `livery.glow` (default #ffb060).
10. An unknown hull or view uses the `sparrow` silhouette (`top` for an unknown view). Nothing throws.

**Uses:** `ST.models.manifest` (WP-K); `ST.hulls.get` (WP-A); `ST.ships.defaultLivery` (WP-C); `ST.util.rgb`, `ST.util.hex`, `ST.util.clamp` (WP-A).

### build script (`scripts/build_startrader_art.py`) and asset check (`scripts/test-startrader-art.mjs`)

**Purpose.** Turns the raw Codex CLI PNG sheets into the shipped WebPs and builds the atlas, provenance and catalog, with a check mode for CI. It uses Python 3.13 (`py -3.13`) and Pillow ≥ 10, with no other dependencies.

**Public API (CLI)**
```text
py -3.13 scripts/build_startrader_art.py --import <rawdir> <promptsdir> [ids…]   # raw → ui/img/startrader/*.webp + catalog
py -3.13 scripts/build_startrader_art.py [--write]                              # measure WebPs → atlas.json + provenance.json
py -3.13 scripts/build_startrader_art.py --check                                # verify, never writes; exit 0 ok, 1 stale/invalid, 2 usage
py -3.13 scripts/build_startrader_art.py --list                                 # print expected ids and presence
```

**Rules**
1. Paths.
   - `IMG = ui/img/startrader`, `ATLAS = IMG/atlas.json`, `PROV = IMG/provenance.json`, `CATALOG = assets/startrader/art/catalog.json`.
   - Raw input is `<rawdir>/<id>.png`. The prompt `<promptsdir>/<id>.txt` (UTF-8) must exist and be non-empty, else the script exits 1 with `missing prompt: <id>`.
2. `SHEETS` has 99 ids, in this order:
   1. 40 `char-<charId>` in the order of the character list
   2. `goods-1…6`
   3. `equip-1…7`
   4. `emblem-1…4`
   5. `fx-explosion-a`, `fx-explosion-b`, `fx-particles`, `fx-debris`
   6. `port-<kind>` for terran, ocean, desert, jungle, ice, tundra, lava, barren, toxic, gasgiant, city, station, asteroid
   7. `room-` cantina-core, cantina-frontier, cantina-pirate, shipyard-core, shipyard-frontier, outfitter, admin
   8. `event-` distress, derelict, ambush, police, convoy, battle, anomaly, gate, festival, plague, war, peace
   9. `key-title`, `key-gameover`, `key-victory`, `map-galaxy`, `map-universe`
   10. `logo`
3. Processing.
   - WebP uses `method=6`. Alpha kinds add `alpha_quality=100, exact=False`.
   - Resampling is LANCZOS, with upscaling capped at 1.25×.
   - After every resize the alpha cut is applied again and RGB is zeroed where alpha is 0.

| kind (atlas) | ids | grid | alpha cut | trim / fit | cell / target | q | q floor | file cap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| char | char-* | 2×2 | 100 | union of the 4 cell-relative content rects (alpha ≥ 48), the same crop for every cell; scale to fit 0.92·560 wide × 0.98·560 high; bottom-aligned, horizontally centred | 560 | 84 | 72 | 420 KiB |
| icon | goods-*, equip-* | 3×2 | 40 | per cell: crop content, fit 220×220, centred | 256 | 86 | 76 | 200 KiB |
| emblem | emblem-* | 3×2 | 40 | per cell, fit 224, centred; RGB replaced by luminance (neutral metal for tinting) | 256 | 86 | 76 | 160 KiB |
| fx | fx-explosion-* | 4×4 | 16 | union of the 16 cell-relative rects, fit 0.96 of the cell, centred on the union centre | 256 | 82 | 70 | 420 KiB |
| fx | fx-particles, fx-debris | 3×3 | 16 | per cell, fit 0.90, centred | 300 | 82 | 70 | 300 KiB |
| port, room, event | port-*, room-*, event-* | 1×1 RGB | — | centre-crop to 16:9 | 1600×900 | 80 | 68 | 420 KiB |
| key | key-*, map-* | 1×1 RGB | — | centre-crop to 16:9 | 1920×1080 | 82 | 70 | 700 KiB |
| logo | logo | 1×1 RGBA | 24 | content box + 3 % padding | 1400 wide | 88 | 80 | 320 KiB |

4. Size control.
   - When a file is over its cap, quality drops in steps of 4 down to the floor. If it is still over, the import fails with `over cap: <id> <bytes>`.
   - The quality actually used is recorded in the catalog.
5. The fx frame order is fixed, matches `ST.art.FX`, and is part of the Codex prompts:
   - `fx-explosion-a` (small) and `-b` (large): 16 frames in time order
   - `fx-particles`: 0 spark, 1 spark streak, 2 glow dot, 3 shield hit arc, 4 impact flash, 5 smoke puff A, 6 smoke puff B, 7 warp flash, 8 lens flare
   - `fx-debris`: 9 hull fragments (frames 0–8)
6. Catalog:
   ```text
   { version: 1, encoder: "Pillow <ver>",
     sheets: [ { id, file, kind, cols, rows, cw, ch, quality, prompt,
                 tool: "Codex CLI image generation", source: "<id>.png", sourceSha256, sourceSize: [w, h] } ] }
   ```
   Entries are in `SHEETS` order. `--import ids…` replaces only the named entries.
7. `--write` builds the atlas (exact shape of 0.10) and provenance from the committed WebPs and the catalog.
   - Frames are trimmed per cell at alpha ≥ 48. An empty cell is an error.
   - An opaque image gets one frame `[0, 0, w, h, 0, 0]`.
   - Provenance:
     ```text
     { version: 1, tool: "Codex CLI image generation",
       note: "Original generated art for AuraGo StarTrader; not copied from any third-party game or asset pack.",
       files: [ { file, sha256, bytes, prompt, tool, source, sourceSha256, note } ] }
     ```
   - JSON is written with `indent=1`, `ensure_ascii=False`, LF and a trailing newline.
8. `--check` never re-encodes. It fails with `stale: <file> (run: py -3.13 scripts/build_startrader_art.py --write)`, or a precise error, when any of these fails:
   1. The catalog ids equal `SHEETS` in order.
   2. Every WebP exists with size `cols·cw × rows·ch`, in mode RGBA (alpha kinds) or RGB (opaque kinds).
   3. sha256 and bytes equal the provenance.
   4. The recomputed atlas and provenance equal the committed files byte for byte.
   5. Every frame rect lies inside its cell.
   6. Every prompt is non-empty, `tool` is exact and `sourceSha256` has 64 hex chars.
   7. Every file is within its cap.
   8. The `ui/img/startrader/*.webp` total (without `ships/`) is ≤ 27 262 976 bytes.

   With no catalog and no WebP it prints `startrader art: pack absent` and exits 0. A partial pack fails.
9. The expected total is about 20 MiB:

   | group | size |
   | --- | --- |
   | chars | 8.8 MiB |
   | ports, rooms, events | 7.0 MiB |
   | key and map art | 1.8 MiB |
   | icons, emblems, fx | 2.3 MiB |
   | logo | 0.15 MiB |

**Uses:** nothing at run time. The Node suite reads `ST.species.CHARACTERS`, `ST.goods.LIST`, `ST.equipment.LIST` (WP-A) and `ST.factions.emblem` (WP-B) for the id cross-check.

### ST.input (`input.js`)

**Purpose.** Turns keyboard, mouse (tactical aim), gamepad and a touch overlay into the continuous `Input` of 0.8, plus edge-triggered action events. It is active only while the window is active.

**Public API**
```js
ST.input = { create(opts) → InputCtl, ACTIONS };
InputOpts = { isActive: () => boolean, settings: () => Settings /* 0.11; reads controls */, touchHost: HTMLElement | null,
              t: (key) => string, signal: AbortSignal | null };
InputCtl = {
  read() → Input,                        // { thrust, turn, fire, fire2, aimX, aimY, aim } — fresh object per call
  on(action, fn) → unsubscribe(),        // action name or '*'; fn({ action, source: 'key'|'pad'|'touch'|'mouse', shift })
  setMode(mode, surface?) → void,        // mode 'flight'|'menu'|'off'; surface for mouse aim (2D only):
                                         //   { canvas, toWorld(px, py) → {x, y}, origin() → {x, y} } | null
  dispose() → void
};
ACTIONS = ['target_next','target_nearest','target_cycle','hail','dock','jump','autopilot','cruise','map','view',
           'board','pause','warp','zoom_in','zoom_out']        // last two: ADDITION
```

**Rules**
1. Key map, by `event.code`:

| input | keys | gamepad (standard mapping) | touch |
| --- | --- | --- | --- |
| thrust +1 / −1 | KeyW, ArrowUp / KeyS, ArrowDown | left stick −Y / +Y; RT (b7) analog +, LT (b6) analog − | stick |
| turn +1 (left) / −1 | KeyA, ArrowLeft / KeyD, ArrowRight | left stick −X / +X | stick |
| fire (held) | Space; mouse button 0 (mouse mode) | A (b0) | FIRE |
| fire2 (held) | KeyF; mouse button 2 (mouse mode) | B (b1) | MSL |
| target_next | KeyR | RB (b5) | — |
| target_nearest | KeyT | X (b2) | TGT tap |
| target_cycle | Tab | LB (b4) | TGT long-press 500 ms |
| hail | KeyH | Y (b3) | HAIL |
| dock | KeyL | d-pad down (b13) | DOCK |
| jump | KeyJ | d-pad right (b15) | JUMP |
| autopilot | KeyP | d-pad up (b12) | AUTO |
| cruise | KeyC | L3 (b10) | CRZ |
| map | KeyM | Back (b8) | MAP |
| view | KeyV | Home (b16, if present) | VIEW |
| board | KeyB | d-pad left (b14) | BRD |
| pause | Escape | Start (b9) | PAUSE |
| warp | KeyX | R3 (b11) | WARP |
| zoom_in / zoom_out | Equal, NumpadAdd / Minus, NumpadSubtract; wheel up / down on the surface | — | — |

2. Listeners.
   - `keydown` and `keyup` on `window` with `{ capture: true, signal }`.
   - `blur` on window and `visibilitychange` on document.
   - Pointer and wheel listeners only on `surface.canvas` and the overlay.
   - `dispose()` aborts every listener and removes the overlay.
3. A keydown is ignored, with no `preventDefault`, when any of these holds:
   - `!opts.isActive()` or `document.hidden`
   - mode is `'off'`
   - `ctrlKey`, `metaKey` or `altKey` is pressed
   - the target is `input`, `textarea`, `select` or `[contenteditable]`
   - it is an edge action with `event.repeat`

   `keyup` always releases the key.
4. `preventDefault`.
   - In `flight` mode: every key in the table.
   - In `menu` mode: only Escape (emits `pause`) and KeyM (emits `map`), and there is no continuous input.
   - `stopPropagation` is never called.
5. On `blur`, on `visibilitychange` to hidden, and on any `read()` while `!isActive()`: all held keys, buttons, touch pointers and sticks are cleared, and `read()` returns zeros with `aim: false`.
6. Combining sources.
   - `thrust = clamp(keys + pad + touch, −1, 1)`, and the same for `turn`. Keys contribute ±1, and opposite keys cancel.
   - `fire` and `fire2` are the OR of all sources.
7. Gamepad.
   - It is polled in `read()`. The first connected pad with `mapping === 'standard'` is used, else index 0.
   - The left stick uses a radial dead zone 0.18 with rescale: `v = s·min(1, (|s| − 0.18)/0.82)/|s|`.
   - Triggers count above 0.05. Pad thrust is `max(−stickY, RT) − LT`.
   - Edges fire on the rising button edge.
   - In mouse mode, the right stick with `|r| > 0.5` sets `aim = true` and `aim = origin() + 600·unit(r.x, −r.y)`.
8. Mouse aim is on only when all of these hold:
   - `settings().controls === 'mouse'`
   - mode is `flight` with a surface set
   - the pointer is over the canvas and its last move was ≤ 3 000 ms ago

   While it is on:
   - `read()` calls `surface.toWorld(px, py)` every frame.
   - `contextmenu` is prevented.
   - `wheel` is prevented (`passive: false`) and emits `zoom_in`/`zoom_out`, at most one per 80 ms.
9. Touch overlay: a `div.stt-touch` in `touchHost`.
   - It becomes visible on the first touch pointerdown on the host, or at once when `matchMedia('(any-pointer: coarse)')` matches. It is hidden unless the mode is `flight`.
   - **Stick:** appears where the thumb lands in the left 40 %. `R = 60` CSS px, knob 28 px, radial dead zone 0.12 with rescale. `thrust = −dy/R`, `turn = −dx/R`, both clamped.
   - **Buttons:** `button.stt-touch-btn[data-action]` with `aria-label = t('startrader.input.<action>')`.
   - Pointer handling: `setPointerCapture`, `preventDefault` on pointerdown, and `touch-action: none`.
10. Events are dispatched synchronously (keys in the handler, pad edges in `read()`). Listener exceptions are caught.

**Uses:** `ST.util.clamp` (WP-A).

### ST.hud (`hud.js`)

**Purpose.** The DOM flight HUD over either view: radar, target panel with the target's sprite, bars, navigation, mode flags, message ticker, weapons and a wanted indicator. DOM writes are throttled to 15 Hz. It maps WP-E's published SimEvent fields to messages, and the results of `requestDock`/`requestJump` to refusal texts.

**Public API**
```js
ST.hud = {
  create(ctx) → Hud,
  refusal(kind, result) → TextRef | null     // ADDITION: kind 'dock'|'jump'; result of ST.sim.requestDock/requestJump
};
HudCtx = { el(tag, props, children), t(key), fill(key, params), settings: () => Settings, lang: string };
Hud = {
  root: HTMLElement,                         // div.stt-hud; flow mounts it above the view canvas
  update(sim, world, frame) → void,          // frame = Frame (see view2d); uses frame.events, frame.now, frame.view
  message(text, opts) → void,                // text: TextRef | string(localised); opts { tone:'info'|'warn'|'alert'|'good', ttl: 4000 }
  dispose() → void
};
```

**Rules**
1. Layout (`desktop-app-startrader-flight.css`, CSS grid, `container-type: size` on `.stt-hud`, sizes in `cqmin`):
```text
+-------------------------------------------------------------------------------+
| NAV Lykos Prime  4 210 u  ETA 00:38        [CRUISE][AUTO][MASS][JUMP 62%][x4] |
|                                                         [WANTED  1 200 cr]   |
|                                                                               |
| > Police scan complete                                     +---------------+  |
| > Cargo pod scooped: 4 x Spices                            | TARGET        |  |
| +---------+                                                | [top sprite]  |  |
| | radar   |  HULL [######----]   SPD 184 u/s               | Kaal Vex      |  |
| |  . ^ .  |  SHLD [#########-]   PULSE x2 [===]            | Corsair HOST. |  |
| |    o    |  ENGY [#######---]   SEEKER  6                 | H [####-]     |  |
| +---------+  FUEL [####------]   (ticker above, max 4)     | S [##---]     |  |
|                                                            | 1 240 u       |  |
|                                                            | 4 x Spices    |  |
+-------------------------------------------------------------------------------+
```
   - The root has `pointer-events: none` and contains no interactive elements.
2. Throttling.
   - Events are queued on every `update` call.
   - DOM writes happen at most every 66 ms, and only for changed values: bars when they move by ≥ 0.005, texts when the string differs.
   - Bars are `i` children with `transform: scaleX(v)`.
   - The radar redraws at most every 33 ms.
3. Values, with `p = ST.sim.player(sim)`:
   - Hull, shield and energy: `p.hp/p.maxHp`, `p.shield/p.maxShield`, `p.energy/p.maxEnergy`.
   - Fuel: `world.player.ship.fuel / ST.ships.stats(world.player.ship).fuel`, shown with 1 decimal.
   - Speed: `round(hypot(p.vx, p.vy))`.
   - Flags, each a `span[data-on]`:
     - `CRUISE` when `sim.cruise`
     - `AUTO` when `sim.autopilot`
     - `MASS` when `ST.sim.massLocked(sim)`
     - `JUMP nn%` while `sim.jump`, with `nn = round(clamp(sim.jump.charge/3, 0, 1)·100)`
     - `×4` when `sim.speed === 4`
4. Navigation.
   - Name: `ST.galaxy.body(seed, nav.id).name` for kind `'body'`, `t('startrader.hud.nav_jump')` for kind `'jump'`.
   - Distance: `"4 210 u"` below 10 000, else `"12.4 ku"`.
   - ETA: `dist/vc` with `vc = v·dir`, shown as `mm:ss`, or `--:--` when `vc ≤ 1` or the ETA is over 99 min.
5. Radar.
   - Canvas 168×168 CSS px at dpr ≤ 2, range 4 000. North-up for `frame.view === '2d'`, heading-up for `'3d'`.
   - Contents: `sim.ents` without the player and without cloaked ents, `sim.pods` and `sim.bodies`.
   - Shapes: trader square, police diamond, pirate triangle, navy hexagon, hunter cross, civ circle, player chevron at the centre. Disabled ents are hollow.
   - Colours: hostile #ff5b45, neutral #ffcf6e, friendly #64e0a0. Pods #c9b8ff. Bodies #8a97b8 rings of radius `max(2, r·scale)`.
   - The target gets a bracket and the nav point a diamond. Anything out of range sits on the rim as a chevron.
6. Target panel, shown while `sim.target` and `ST.sim.ent(sim, id)` exist:
   - Name, `t(ST.hulls.nameKey(e.hull))`, faction `short` from `ST.factions.get(seed, e.faction)` (omitted when null), stance, hull and shield bars, distance.
   - A 112×112 sprite canvas drawn with `ST.shipArt.draw(c, e.hull, 'top', e.livery, 56, 56, { rot: 0, length: 96 })`. It is redrawn only when the target id or livery changes, or on `ST.shipArt.onChange` for that hull.
   - Cargo scan, when `dist ≤ p.stats.scanRange`:
     - `scanRange` 0 shows `hud.cargo_unknown`.
     - Otherwise up to 4 lines `fill('startrader.hud.cargo_line', { qty, name })` with the highest qty first, or `hud.cargo_empty` when there is no cargo.
     - Plus `hud.bounty` when `e.bounty > 0`.
7. Weapons: one row per fitted item group of `p.mounts`.
   - Each row shows `t(ST.equipment.nameKey(item))`, `×n`, and a cooldown bar `clamp(1 − cool·rate, 0, 1)`. Secondaries also show `mount.ammo`.
   - A row turns red when the energy is below `weapon.energy`.
   - A beam mount with `mount.beam` set shows a solid bar.
8. Wanted indicator.
   - `key = ST.diplomacy.ownerKey(world.seed, ST.world.diplo(world)[sim.g], sim.s)`, then `ST.law.status(world, key)`.
   - Recomputed every 1 000 ms and on every `crime` event.
   - `offender` shows `hud.law_fine {amount}`, `wanted` shows `hud.law_wanted {amount}`, `fugitive` shows `hud.law_fugitive`. Hidden when clean or when `key` is null.
9. Ticker.
   - At most 4 visible lines (`div.stt-hud-line[data-tone]`). ttl 4 000 ms, or 6 000 for alert.
   - Queue cap 12; the oldest line is dropped.
   - The same text within 1 500 ms adds a `×n` suffix instead of a new line.
10. Event mapping, using only the fields listed in the shared conventions. Unlisted types and values are ignored. `isP(ev)` means `ev.byPlayer === true || ev.killer === sim.playerId || ev.by === sim.playerId`.

| SimEvent | condition | key | tone |
| --- | --- | --- | --- |
| msg | always | `ev.text` (TextRef) | `ev.tone` or info |
| crime | `isP(ev)` | hud.msg_crime {crime: t('startrader.law.crime.' + ev.crime)} | alert |
| kill | `isP(ev)` | hud.msg_kill {name: last-seen name of `ev.id`, else `t(hulls.nameKey(hull))`, else `t('startrader.hud.unknown')`} | good |
| scoop | always | hud.msg_scoop {qty: ev.qty, name: t(ST.goods.nameKey(ev.commodity))} | good |
| alarm | `ev.level !== 0`; `ev.reason` 'missile' / 'hull' / 'scan' / other | hud.msg_alarm_missile / _hull / _scan / hud.msg_alarm | alert |
| cruise | `ev.blocked` / `ev.on` / otherwise | hud.msg_cruise_blocked / _on / _off | warn / info / info |
| charge | `ev.state` 'start' / 'cancel' ('done' shows nothing) | hud.msg_jump_start / hud.msg_jump_abort | info / warn |
| shield | `ev.id === sim.playerId && ev.state === 'down'` | hud.msg_shield_down | alert |

    `dock` events carry no refusal and produce no message.
    Two local checks:
    - `hud.msg_low_fuel` once per system when `fuel/capacity < 0.15`
    - `hud.msg_hull_critical` when the hull is below 25 %, at most once per 20 s
11. `ST.hud.refusal(kind, result)` is static and pure.
    - It returns `null` when `result === true` or `result.ok === true`.
    - Otherwise it reads `result.reason` (a `false` result counts as reason `null`):

    | kind | reason → key |
    | --- | --- |
    | dock | `range` → hud.msg_dock_range, `speed` → hud.msg_dock_speed, `none` → hud.msg_dock_none, anything else → hud.msg_dock_denied |
    | jump | `masslock` → hud.msg_jump_masslock, `clearance` → hud.msg_jump_clearance, `fuel` → hud.msg_jump_fuel, `range` → hud.msg_jump_range, anything else → hud.msg_jump_blocked |

    Flow calls `hud.message(ST.hud.refusal('dock', r), { tone: 'warn' })` when the result is not null.
12. Numbers use `Intl.NumberFormat(ctx.lang)`, cached, integers only. Credits get the suffix `t('startrader.hud.cr')`.
13. `update(null, …)` (hyperspace) hides every panel except the ticker. `dispose()` removes the root and unsubscribes.

**Uses:** `ST.sim.player`, `ST.sim.ent`, `ST.sim.massLocked` (WP-E); `ST.world.diplo` (WP-C); `ST.diplomacy.ownerKey`, `ST.factions.get`, `ST.galaxy.body` (WP-B); `ST.law.status` (WP-D); `ST.hulls.get`, `ST.hulls.nameKey`, `ST.goods.nameKey`, `ST.equipment.get`, `ST.equipment.nameKey` (WP-A); `ST.ships.stats` (WP-C); `ST.shipArt.draw`, `ST.shipArt.onChange` (WP-I); `ST.util.clamp`, `ST.util.dist`, `ST.util.text` (WP-A).

### ST.view2d (`view2d.js`)

**Purpose.** The tactical top-down canvas renderer of the running `Sim`, implementing `View`. It owns the camera, ground, star, planets, belt, stations, jump rings, ships with engine glows, brackets and the quality governor. Shots, fx and the hyperspace transition are delegated to `ST.view2dFx`. The budget is 4 ms per frame at 1080p.

**Public API**
```js
ST.view2d = { create(opts) → View };
View2dOpts = { host: HTMLElement, settings: () => Settings, onFallback: null /* unused in 2D */ };
View = {
  kind: '2d', canvas: HTMLCanvasElement,                 // canvas.stt-view2d, appended to host
  setSystem(sim, world) → void,                          // new system: ground, belt, body cache, requests textures
  render(sim, world, frame) → void,                      // sim may be null (hyperspace / between systems)
  resize(w, h) → void,                                   // CSS px of host
  setQuality(q) → void,                                  // 'auto'|'low'|'medium'|'high'|'ultra'
  hyper(mode, opts) → void,                              // mode 'start'|'stop'; opts { palette: {a,b,c,sky}, duration: 3000 }
  camera(cmd) → { mode: 'follow', zoom, x, y },          // cmd: 'zoom_in'|'zoom_out'|'reset'|index 0..5|undefined
  pick(px, py) → { kind: 'ship'|'body', id } | null,
  stats() → { kind: '2d', ms, dpr, zoom, drawn: { ships, shots, bodies, fx }, spheres, sprites },
  dispose() → void,
  screenToWorld(px, py) → { x, y },                      // ADDITION (mouse aim)
  worldToScreen(x, y) → { x, y }                         // ADDITION
};
Frame = { dt /* real s since last render, ≤ 0.25 */, now /* performance.now ms */, alpha /* 0..1 step fraction */,
          events: SimEvent[] /* drained once by flow */, view: '2d'|'3d' };
Cam   = { x, y, zoom, W, H, dpr, quality, reduced: boolean,
          toScreen(x, y) → [sx, sy], last(id) → { hull, name, radius, x, y } | null }   // passed to ST.view2dFx
```

**Rules**
1. Canvas.
   - The backing size is `round(w·dpr) × round(h·dpr)`, with `dpr = min(devicePixelRatio, cap, governor)`. Caps: low 1, medium 1.5, high, ultra and auto 2.
   - Font `12px "Share Tech Mono", monospace`.
2. Camera.
   - Target = player + look-ahead `v·0.35 s`, clamped to `0.25·min(W, H)/zoom`. Exponential follow with τ = 0.12 s. With reduced motion it snaps, with no look-ahead.
   - Zoom levels `Z = [0.0625, 0.125, 0.25, 0.5, 1, 2]`, default index 4, easing τ = 0.18 s. During `sim.cruise` the effective zoom is `min(Z[i], 0.25)`.
3. Drawn ent positions are `x + vx·alpha/60`, `y + vy·alpha/60`.
4. Ground, built once per `setSystem`. The same `g-s` is a no-op.
   - The stream is `ST.rng.stream(world.seed, 'v2d-sky', systemId)`. Two 1024² tiles:
     - far: 8 nebula blobs in palette a, b, c with alpha 0.06–0.14, plus 700 stars of 0.5–1.2 px
     - near: 220 stars of 1–2 px in #fff4ea, #cad7ff or #ffd2a1
   - They are wrapped with ≤ 4 `drawImage` calls each, at parallax 0.02 and 0.06. Low quality draws the far tile only.
5. Star: a cached radial glow per colour (`ST.planetArt.starColor(system.star.cls)`), size `6·star.radius·zoom` (≤ 2048 px), plus a disc.
6. Orbits are 1 px `rgba(255,255,255,0.07)` circles, culled when off screen.
   - The belt is two rings at alpha 0.06, plus 200 / 400 / 600 precomputed rocks (low / medium / high and ultra), drawn as 1–3 px `fillRect`s.
7. Bodies: `sim.bodies` joined with `ST.galaxy.body(seed, id)`.
   - Planets are drawn with `ST.planetArt.sphere(ctx, body, sx, sy, r·zoom, { light })`, where `light = atan2(by, −bx)` (the screen direction toward the star at the origin).
   - `setSystem` calls `ST.planetArt.request(body, 512)` per planet.
   - Bodies smaller than 2 px are dots in `mean`.
   - Stations: 2 rings plus 6 spokes. Asteroid bases: a 9-gon jittered from the seed. Both are #b9b2a3 with #ffcf7a lights.
   - The nav body gets a dashed landing circle at `land`, alpha 0.35.
8. Jump rings: dashed circles of radius `ST.sim.C.JUMP_CLEAR` (fallback 2 500 when absent) around every body centre, alpha 0.10.
   - Shown when zoom ≤ 0.25, or during `sim.jump`, or when `sim.nav.kind === 'jump'`. The jump nav point gets a diamond.
9. Ships.
   - Order: others by radius descending, then the player last.
   - Each is drawn with `ST.shipArt.draw(ctx, e.hull, 'top', e.livery, sx, sy, { rot: π/2 − e.heading, length: 2·hull.radius·zoom, flash })`. `flash` decays 1 → 0 over 0.12 s after a `hit` whose nearest ent (within 2·radius) is `e`.
   - Below 6 px length a 3 px stance-coloured dot is drawn. The player is always at least 10 px.
   - Cloaked ents are skipped, except the player, who is drawn at alpha 0.35.
   - **Engine glows** (not on low quality) sit at `shipArt.info(hull, 'top').engines`, mapped to world space with `metres → units = 2·radius/info.length`.
     - Each is a cached 64 px radial glow in `(e.livery && e.livery.glow) || '#ffb060'`, drawn with `'lighter'`.
     - The size is `r·(0.6 + 0.8·max(0, thr))`, with `thr = e.ctl ? e.ctl.thrust : 0`.
     - When `engines` is null, one glow sits at `f = −0.5·length`.
10. Brackets.
    - Target: 4 corners at `max(radius·zoom·1.4, 10) + 6` px in the stance colour.
    - Off-screen target and nav: an edge arrow inset 24 px, with a distance label.
    - In mouse mode: dashed rings at the largest fitted primary and secondary `weapon.range`, plus a reticle at the last aim point.
11. Layer order per frame:
    1. ground
    2. star
    3. orbits and belt
    4. bodies
    5. jump rings
    6. `fx.shots`
    7. ships
    8. `fx.draw`
    9. brackets
    10. `fx.drawHyper`

    `fx.events(frame.events, sim, cam)` runs before any drawing. `hyper()` forwards to `fx.hyper`. `render(null, …)` draws ground and hyper only.
12. `pick`: the nearest ship within `max(12 px, radius·zoom)`, else a body within `r·zoom`, else `null`.
    - `screenToWorld` and `worldToScreen` use the smoothed camera and the rule 2 mapping.
13. Budget.
    - The render-time EMA (α 0.1) is reported as `stats().ms`.
    - With `'auto'`, an EMA above 4 ms for 120 frames lowers the governor dpr by 0.25 (min 1). Below 2.5 ms for 600 frames it rises by 0.25.
    - No canvases or gradients are allocated per frame.
14. Each layer is wrapped so that a failure skips that layer and logs once. `render` never throws.
15. The file stays below 800 lines.

**Uses:** `ST.sim.player`, `ST.sim.ent`, `ST.sim.C.JUMP_CLEAR` (WP-E); `ST.galaxy.system`, `ST.galaxy.galaxy`, `ST.galaxy.body` (WP-B); `ST.hulls.get`, `ST.equipment.get` (WP-A); `ST.planetArt.sphere`, `ST.planetArt.request`, `ST.planetArt.starColor`, `ST.shipArt.draw`, `ST.shipArt.info` (WP-I); `ST.view2dFx.create` (WP-J); `ST.rng.stream`, `ST.util.*` (WP-A).

### ST.view2dFx (`view2d-fx.js`, new file)

**Purpose.** The 2D shot, effect and hyperspace layer used by `view2d`. It draws bolts, beams from `mount.beam`, missiles with trails, mines and pods, spawns sprites from SimEvents, and draws the hyperspace transition.

**Public API**
```js
ST.view2dFx = { create(opts) → Fx2d };
Fx2dOpts = { reduced: () => boolean };
Fx2d = {
  events(events, sim, cam) → void,          // spawn fx; called once per render before drawing
  shots(ctx, sim, cam, frame) → number,     // bolts, beams, missiles, mines, pods; returns drawn count
  draw(ctx, cam, frame) → number,           // active sprites and sparks; returns active sprite count
  hyper(mode, opts) → void,                 // 'start' {palette, duration=3000} | 'stop'
  drawHyper(ctx, cam, frame) → boolean,     // true while a transition is active
  counts() → { sprites, sparks, trails },
  clear() → void
};
```

**Rules**
1. Bolts are `sim.shots` with `kind 'bolt'`, at most 256 drawn.
   - They are batched into one path per colour and stroked twice with `'lighter'`: glow 5 px at alpha 0.25, core 1.6 px at alpha 1.
   - Length `0.035·hypot(vx, vy)` units, at least 4 px.
2. Beams: every ent `e` and mount `m` with `m.beam` truthy.
   - Origin `(m.beam.x, m.beam.y)` when present, else `e + rot(e.heading)·m.hp`. `m.hp = [fwd, left]` is in sim units: `x = e.x + fwd·cos h − left·sin h`, `y = e.y + fwd·sin h + left·cos h`.
   - Direction `m.beam.heading ?? e.heading`, length `m.beam.len` units. A beam without a finite `len` is skipped.
   - Colour `ST.equipment.get(m.item).weapon.color` (default #6fe3ff). Core 3 px plus glow 9 px with `'lighter'`, alpha flickering 0.8–1.0.
3. Missiles (`kind 'missile'`): an 8-unit triangle plus a trail.
   - The trail has 18 points, sampled when `sim.tick` changes, drawn as fading segments and kept 0.4 s after the shot is gone.
   - Every 3rd point gets an `FX.smokeA` puff of 6 units at alpha 0.3. Low quality has no trails.
   - Mines (`kind 'mine'`): a 5-unit circle blinking at 2 Hz.
   - Pods: a 6-unit rotating square #c9b8ff with outline, blinking when `life < 10`.
4. Event effects use `ST.art.FX` indices only. At most 48 sprites and 160 sparks; a new spawn beyond the cap replaces the oldest. `Math.random` is allowed.
   - `explode`:
     - `r` = the radius of the hull of `ev.id` (cache), else `ev.size` when it is a number, else `{ small: 9, medium: 18, large: 32 }[ev.size]`, else 12.
     - Sheet `FX.large` when `r ≥ 20` or `ev.size === 'large'`, else `FX.small`. 16 frames over 0.9 s, size `5·r` units.
     - A flash circle with alpha ≤ 0.6 (≤ 0.25 with reduced motion).
     - For `r ≥ 14`, 4–8 `FX.debris` pieces (frames 0–8) drift and spin, fading over 1.6 s.
   - `hit {x, y}`: `FX.impact` for 0.12 s at 24 units, plus 6 sparks (`FX.spark` / `FX.streak`) over 0.25 s.
   - `shield {id, state}`: around the ent of `ev.id` (live, else cache).
     - `state 'down'`: a #8fd8ff ring expanding 1.0 → 1.8·r over 0.4 s.
     - Any other state: an `FX.shieldArc` sprite at 2.6·r for 0.3 s, with `'lighter'`.
   - `scoop {x, y}`: `FX.glow`, 0.3 s, 18 units, #c9b8ff tint.
   - `jumpin` / `jumpout {id, x, y}`: `FX.warp`, 0.5 s, `6·r` units (r from the cache, else 12).
   - Missing sheets fall back to expanding #ffb347 and white circles.
5. Hyper transition (`duration` ms):
   - 0–25 %: 240 streaks (120 on low) radiating out and lengthening
   - 25–85 %: a streak tunnel in palette a, b, c
   - 85–100 %: a white flash fading out
   - Reduced motion: a radial palette fade with no streaks and flash ≤ 0.25
   - `'stop'` or the end of the duration ends it.
6. `clear()` drops trails, sprites, sparks and the transition. The file stays below 700 lines.

**Uses:** `ST.art.draw`, `ST.art.frame`, `ST.art.FX` (WP-I); `ST.equipment.get`, `ST.hulls.get`, `ST.util.*` (WP-A).

### Flight stylesheet (`ui/css/desktop-app-startrader-flight.css`, WP-J)

**Rules**
1. Every selector starts with `.stt-app`. The classes are:
   - `stt-view2d`
   - `stt-hud` and `stt-hud-*`
   - `stt-touch`, `stt-touch-stick`, `stt-touch-knob`, `stt-touch-btn`
   - `stt-portrait`, `stt-portrait-canvas`
2. No `!important`, no `url(`, no `@import`, no `cc-` or `ad-` prefixes. Every `animation` and `transition` sits inside `@media (prefers-reduced-motion: no-preference)` under `.stt-app:not(.stt-reduced)`.
3. Tokens on `.stt-app .stt-hud`:

   | token | value |
   | --- | --- |
   | `--stt-hud-amber` | `#ffb347` |
   | `--stt-hud-cyan` | `#6fe3ff` |
   | `--stt-hud-red` | `#ff5b45` |
   | `--stt-hud-green` | `#64e0a0` |
   | `--stt-hud-panel` | `rgba(10,8,20,0.55)` |
   | `--stt-hud-edge` | `rgba(255,179,71,0.4)` |

   Fonts are `var(--stt-font-mono, "Share Tech Mono", monospace)` and `var(--stt-font-head, "Barlow Condensed", sans-serif)`. The `@font-face` rules come from WP-F.
4. The touch overlay uses `touch-action: none`. Buttons are at least 44×44 px; FIRE is 84 px. The overlay pads with `env(safe-area-inset-*)`.

### Texts

- Key schemes:
  - `startrader.hud.<name>` (WP-J). Examples:

    | key | text |
    | --- | --- |
    | `startrader.hud.nav_jump` | "Jump point" |
    | `startrader.hud.eta` | "ETA {time}" |
    | `startrader.hud.flag_cruise` | "CRUISE" |
    | `startrader.hud.cargo_line` | "{qty} × {name}" |
    | `startrader.hud.law_wanted` | "WANTED {amount} cr" |
    | `startrader.hud.msg_scoop` | "Cargo pod scooped: {qty} × {name}" |
    | `startrader.hud.msg_jump_masslock` | "Jump blocked: mass lock" |
    | `startrader.hud.msg_dock_speed` | "Too fast to dock" |
    | `startrader.hud.stance_hostile` | "hostile" |
    | `startrader.hud.unknown` | "unknown contact" |

  - `startrader.input.<action>` (WP-J): touch labels and aria. Examples: `startrader.input.fire` "Fire", `startrader.input.target_nearest` "Target", `startrader.input.stick` "Steering stick".
  - `startrader.view.<name>` (WP-J): `startrader.view.hyper` "Hyperspace", `startrader.view.canvas` (canvas aria-label).
  - `startrader.portrait.<name>` (WP-I): `startrader.portrait.alt` "{name}, {species}", `startrader.portrait.loading`.
- Estimate: about 4 keys in `assets/startrader/i18n/en/i.json` and about 86 in `assets/startrader/i18n/en/j.json`:
  - hud: 66
    - bars 4, flags 6, nav 4, units 4, stance 3, roles 6, target 6, law 3, misc 2
    - messages 28: crime, kill, scoop, alarm ×4, cruise ×3, jump start/abort, jump refusals ×5, dock refusals ×4, shield_down, low_fuel, hull_critical, plus 5 spare
  - input: 16
  - view: 4
- Referenced, not owned: crime names (`startrader.law.crime.<type>`, WP-D); hull, goods and equipment names (the WP-A `nameKey` functions).
- The build script and the Node suites have no visible texts.

### Tests

`scripts/test-startrader-art.mjs` (WP-I). It loads `planet-pixels.js` through `loadCore` (strict core sandbox), and the dom modules in a vm sandbox with stub `document`, `Image`, `fetch` and a canvas 2D recorder.
- PASS art-atlas-validate (valid atlas accepted, one bad sheet dropped, version 2 rejected)
- PASS art-url-cache-bust (`?v=` + BUILD_VERSION; `'dev'` fallback)
- PASS art-load-never-rejects (throw, 404, oversize, bad JSON → `false`)
- PASS art-lazy-first-use (no Image created before `image`/`draw`/`prefetch`)
- PASS art-draw-trim-offsets (exact trimmed destination rect for 'cell' and 'contain')
- PASS art-draw-fallback (missing sheet: no throw, `false`, fallback by kind)
- PASS art-onchange-coalesced (one callback per id per frame; unsubscribe; throwing listener isolated)
- PASS art-lru-evicts (over 128 MiB evicts least recent; keeps sheets used < 1 500 ms)
- PASS art-dispose-refcount (two loads, one dispose keeps caches; second clears)
- PASS art-fx-frames (`ST.art.FX` frozen and equal to the build-script rule 5 order)
- PASS art-pack (atlas, catalog and provenance consistent, 99 ids, 26 MiB budget, rects in cells, tool string; or `pack absent`)
- PASS art-icon-refs (every [sheet, frame] in goods, equipment and emblems resolves with frame < 6; 40 char ids equal ST.species.CHARACTERS)
- PASS planet-core-sandbox (planet-pixels.js runs under loadCore with no window, timer or Math.random access)
- PASS planet-deterministic (same body gives the same hash; another seed differs)
- PASS planet-job-equals-pixels (job stepped in chunks of 1, 7 and 64 rows equals pixels() byte for byte)
- PASS planet-all-kinds (12 kinds yield maps; lava and city emissive; gasgiant clouds null; station null)
- PASS planet-seamless (mean |column 0 − column w−1| < 6 per channel)
- PASS planet-ring-tilt (`rings` truthy gives `inner < outer`; tilt in [−0.35, 0.35])
- PASS planet-request-dedupe-abort (two requests for one key share a promise; abort resolves null; onChange fires once)
- PASS planet-sphere-cache (same quantised light reuses the cache; 64-step quantisation; no sync generation)
- PASS planet-starcolor
- PASS shipart-recolour-rule (hsv math per 0.9 for zone A, zone B, half weight; null livery returns an equal copy; inputs unmutated)
- PASS shipart-silhouette (no manifest gives a canvas, `fallback`, `length = 2·radius`, all 14 hulls)
- PASS shipart-hardpoint-mapping (top `u = −x, f = z`; side `u = −z, f = y`; hero null)
- PASS shipart-cache-cap (49th livery evicts the oldest; 5th recolour in a frame is deferred and later fires onChange)
- PASS portraits-fallback-species (10 species × 4 moods draw without throwing)
- PASS portraits-talk-alternates (fake timers: frames alternate 1 and base; reduced motion holds 1)
- PASS art-file-lines (art.js, portraits.js, planet-pixels.js, planet-art.js, ship-art.js each < 1 000 lines)

`scripts/test-startrader-flight.mjs` (WP-J; requested file, see Requests):
- PASS input-keys-continuous (W+A → thrust 1, turn 1; opposite keys cancel)
- PASS input-edge-actions (each of the 15 actions once; `repeat` ignored)
- PASS input-inactive-ignored (no events, no preventDefault)
- PASS input-blur-clears
- PASS input-preventdefault-modes (flight vs menu; ctrl, meta and alt pass through; editable targets ignored)
- PASS input-gamepad-deadzone (0.1 → 0; radial 0.59 → 0.5)
- PASS input-gamepad-edges
- PASS input-mouse-aim (toWorld used only in mouse controls with a surface)
- PASS input-touch-stick (dx = −36 px with R 60 → turn 0.545 after the dead zone)
- PASS hud-throttle-15hz (100 updates in 1 s of fake time give ≤ 16 write passes)
- PASS hud-ticker (dedupe ×n, cap 12, max 4 visible)
- PASS hud-flags (cruise, auto, mass, jump %, ×4 reflect the sim)
- PASS hud-event-fields (shield.state 'down', alarm.reason, charge 'cancel'/'done', kill.killer and byPlayer, scoop commodity: the expected keys; legacy fields `down`, `kind`, `by` on kill do nothing)
- PASS hud-kill-name-cache (kill of an ent already gone from sim.ents uses the last-seen name)
- PASS hud-refusal-text (dock and jump reason tables; ok and true give null; unknown reason gives the generic key)
- PASS hud-target-panel (sprite drawn once per target or livery; bars scaled)
- PASS hud-radar-roles (shape table covers all 7 roles; cloaked skipped)
- PASS view2d-world-screen-roundtrip
- PASS view2d-heading-rot (shipArt.draw gets `rot = π/2 − heading`, length = 2·radius·zoom)
- PASS view2d-zoom-cruise-cap
- PASS view2d-ground-once (same system builds once)
- PASS view2d-jump-clear-const (ring radius = ST.sim.C.JUMP_CLEAR; 2 500 when absent)
- PASS view2d-thrust-ctl (glow size follows ent.ctl.thrust; a missing ctl gives 0.6·r)
- PASS view2d-null-sim-hyper (render(null) during hyper, no throw)
- PASS fx2d-beam-from-mount (mount.beam.len draws a beam; shots without beams add none; missing len skipped)
- PASS fx2d-explode-size (cached hull radius beats ev.size; numeric and enum size fallbacks; sheet choice)
- PASS fx2d-frame-indices (hit, shield, scoop and jump use only `ST.art.FX` indices)
- PASS fx2d-caps (300 explode events → ≤ 48 active)
- PASS view2d-call-budget (40 ships and 200 shots: drawImage ≤ 140, stroke ≤ 40 on the stub ctx)
- PASS flight-file-lines (input.js, hud.js, view2d.js, view2d-fx.js each < 1 000 lines)
- PASS flight-css-rules (scope, no !important, motion gated, no cc-/ad-)

### Risks

- WP-K implements the same `View` interface, so any drift breaks view switching. WP-K adopts the signatures and the `Frame` argument fixed here.
- WP-E's event and field enums (`shield.state`, `alarm.reason`, refusal `reason`, `mount.beam`) are read defensively here. A value outside the listed sets degrades to a generic message or no effect. The `hud-event-fields` test pins the agreed set.
- Planet generation (about 60 ms at 512, 200+ ms at 1024) and large sphere renders can stall the main thread. Mitigation: `PixelJob` slicing at 4 ms, the 768 sphere cap and fallback discs.
- Decoded image memory: 40 bust sheets at about 1.2 MiB decoded each, plus 1600×900 backdrops. Mitigation: the 128 MiB LRU and per-screen `prefetch`.
- HSV recolouring of hero sprites costs about 10 ms each. Mitigation: at most 4 jobs and 6 ms per frame, deferral and caching.
- Window-level capture listeners could steal keys from other windows. Mitigation: the `isActive` guard, modifier pass-through, the editable-target check, and menu mode leaving Tab, Space and the arrows alone.

### API additions

- `ST.art.prefetch(ids)`: lets screens warm their sheets without drawing.
- `ST.art.stats()`: for debugging, the harness and the LRU tests.
- `ST.art.FX`: the binding fx frame map shared by J (2D) and K (3D), so that the frame orders cannot diverge.
- `ST.portraits.MOODS`: shared mood index names.
- `ST.planetPixels` (`KINDS, SIZES, ATMO, snap, key, pixels, job, starColor`) in new core file `planet-pixels.js`: the DOM-free painter, split out to keep files under 1 000 lines and Node-testable.
- `ST.planetArt.pixels(body, size)`: the cached pixel core, for 3D and tests.
- `ST.planetArt.request(body, size, signal)`: time-sliced generation for view2d, view3d, map and hub.
- `ST.planetArt.onChange(fn)`: repaint notification.
- `ST.planetArt.clear()`, `ST.shipArt.clear()`: memory release on the last window dispose.
- `Texture.{tilt, atmo, mean}` and `Pixels.{atmo, mean}`: the shared axial tilt and ring plane, the atmosphere colour for 3D, the fallback colour.
- `ST.shipArt.recolour(pixels, mask, paints, livery)`: named in 0.9 as the single livery implementation, missing from 0.12.
- `SpriteInfo.pending` and `fallback`: tell the HUD and shipyard when to redraw.
- `ST.input.ACTIONS` with `zoom_in`, `zoom_out`: tactical zoom from keys, wheel and flow.
- `ST.hud.refusal(kind, result)`: docking and jump refusal text from the `requestDock`/`requestJump` results, because E sends no refusal events.
- `View.screenToWorld(px, py)` and `View.worldToScreen(x, y)`: for mouse aim and brackets. view3d may return `null`.
- `Frame { dt, now, alpha, events, view }`: the single per-frame argument for `View.render` and `Hud.update`.
- `ST.view2dFx.create(opts)` in new dom file `view2d-fx.js`: shots, fx and hyper for 2D, split out to keep view2d below 1 000 lines.

### Requests to other work packages

- **Coordinator (loader, 0.4):**
  - Insert `planet-pixels.js` (WP-I, *core*) directly before `planet-art.js`.
  - Insert `view2d-fx.js` (WP-J, dom) directly before `view2d.js`.
  - Add `planet-pixels.js` to the `loadCore` module list.
- **WP-E:**
  - Publish `ST.sim.C.JUMP_CLEAR` (2 500, measured from body centres).
  - Publish `sim.jump.charge` in seconds, counting up from 0 to 3.
  - Publish `ent.ctl.thrust` (−1..1).
  - Publish `mount.beam = { len, x?, y?, heading? } | null` in sim units, with `len` clipped at the hit. `Mount.hp = [fwd, left]` is in sim units.
  - Add `x`, `y` to `scoop`.
  - Confirm the enums `shield.state ∋ 'down'`, `alarm.reason ∋ 'missile'|'hull'|'scan'`, `charge.state ∈ 'start'|'cancel'|'done'`, and that `alarm.level` is 0 when cleared.
  - Return `{ ok, reason }` from `requestDock` (reasons `'range'|'speed'|'none'|'denied'`) and from `requestJump` (`'masslock'|'clearance'|'fuel'|'range'|…`).
  - Make SimBody `id` the Body id, with the star as `kind 'star'`.
  - When `Input.aim` is set, steer toward `(aimX, aimY)`; keyboard turn input overrides it.
- **WP-A/C:**
  - `ST.ships.stats(...)` and `Ent.stats` include `scanRange` (units, 0 without a scanner) and `fuel` (capacity).
  - `ST.ships.defaultLivery(hullId)` returns `null` or `{a, b, glow}`.
- **WP-D:** `ST.law.status(world, factionKey)` returns `{ state: 'clean'|'offender'|'wanted'|'fugitive', fine, bounty }`. The keys `startrader.law.crime.<type>` exist.
- **WP-F:**
  - Pass `{ el, t, fill, settings, lang }` to `hud.create`.
  - Set class `stt-reduced` on `.stt-app` when `settings.reducedMotion` is on.
  - Drain `ST.sim.drain` once per frame and pass the same `Frame` to `view.render` and `hud.update`.
  - After `requestDock`/`requestJump`, show `ST.hud.refusal(kind, result)` through `hud.message(..., { tone: 'warn' })` when it is not null.
  - Call `input.setMode` on every state change, with a surface only for 2D.
  - Call `ST.art.load(signal)` once per window and `ST.art.dispose()` in cleanup.
  - Declare the `@font-face` rules for Share Tech Mono and Barlow Condensed.
- **WP-K:**
  - Implement the `View` signatures and `Frame` exactly (`screenToWorld` may return `null`).
  - Use `ST.art.FX` indices for every fx-particles and fx-debris frame (2 = glow dot; smoke is 5 and 6).
  - Read the same E fields as listed in the shared conventions.
  - Build livery textures with `ST.shipArt.recolour`.
  - Make `ST.models.manifest()` return the parsed manifest synchronously, or `null`.
  - Use `ST.planetArt.request`/`texture` for the 3D planets.
- **WP-L:** read the E fields listed in the shared conventions (for example `shield.state`, not `target`).
- **WP-M:**
  - Add `/css/desktop-app-startrader-flight.css` to `desktopAppMaterialsExempt` with the reason "theme-independent skin: StarTrader flight HUD, touch controls and portraits".
  - Assign `scripts/test-startrader-flight.mjs` to WP-J in 0.5.
- **Coordinator (0.10):** write the Codex prompts with the fx frame orders of build-script rule 5.

### Review notes

- Finding 1 (event fields), resolved:
  - J now reads only E's published fields (table in the shared conventions):
    - `shield.state` ('down' → message and ring, other states → arc)
    - `alarm.reason`/`level`
    - `charge` 'start'/'cancel'/'done'
    - `kill.killer`/`byPlayer`, with the name from the last-seen cache
    - `explode.size` plus the cached hull radius
    - `scoop.x/y`
    - beams from `mount.beam`
    - `ent.ctl.thrust`
    - `ST.sim.C.JUMP_CLEAR`
  - Dock and jump refusals come from `ST.hud.refusal` on the `requestDock`/`requestJump` results; the HUD has no dock/denied event mapping.
  - The shared `ST.art.FX` map pins I's fx frame order for J and K. The K and L items are listed in Requests, and the E items (add scoop x/y, confirm the enums) as well.
- Finding 2 (file size), resolved:
  - The planet painter is split into `planet-pixels.js` (core, DOM-free, `PixelJob` row slicing, `Uint8Array` because `Uint8ClampedArray` is not in the core sandbox) and `planet-art.js` (canvases, LRU, request queue, sphere, thumb).
  - Shots, fx and hyper moved from view2d into `view2d-fx.js` (`ST.view2dFx`).
  - Line caps are stated per file and tested by art-file-lines and flight-file-lines.
  - The loader pre-registration is requested from the coordinator.
- Alignment with Part 0.9 as now committed:
  - Sprite geometry is centred at `(w/2, h/2)`, with the side view nose-left and `u = −z`.
  - The recolour rule is the 0.9 HSV formula, as `ST.shipArt.recolour` (replacing the multiply formula). The default livery is `null`.
  - The coordinator sprite-camera request is dropped as superseded.

## Part K — 3D view (WP-K)

### K.0 Shared rules (all WP-K files)

1. Three.js comes only from `window.AuraDriftThree` (three 0.186.1). Each file that needs three reads it through one accessor, `function T3() { return root.AuraDriftThree || null; }`, and calls it when a function runs, never when the file loads. I checked `assets/aura-drift/runtime-entry.mjs`. The bundle exports `export * from 'three'` plus `GLTFLoader`, `cloneSkeleton`, `EffectComposer`, `RenderPass`, `UnrealBloomPass`, `ShaderPass`, `OutputPass`, `SMAAPass` (no-argument constructor), `FXAAPass` (no-argument constructor), `GTAOPass` and `mergeGeometries`. **It has no OrbitControls, DRACOLoader, MeshoptDecoder, RoomEnvironment or KTX2Loader.** WP-K does not use `GTAOPass`. `RenderPass` has a `clearDepth` property in 0.186 (checked in `node_modules/three/examples/jsm/postprocessing/RenderPass.js:87`). `view3d-fx-shaders.js` needs no three and has no accessor.
2. Mapping from sim to scene uses a floating origin. `K.origin = { x, y }` is the player's interpolated sim position. A sim point (x, y) is drawn at scene `(x − ox, h, −(y − oy))`. The flight plane is `h = 0`. Scene coordinates stay below 45 000, so float32 precision is better than 0.005 units.
3. Heading: a ship with sim heading `θ` gets `root.rotation.y = θ + π/2`. This turns model +Z to the scene direction `(cos θ, 0, −sin θ)`. Banking happens on a child `pivot`: `pivot.rotation.z = −clamp(0.5·ω, −0.7, 0.7)`. Here `ω` is the heading rate in rad/s (positive = left), smoothed with τ = 0.2 s. The up vector tilts toward the centre of the turn.
4. Scale per hull: `s = 2·hull.radius / info.length`. `info.length` comes from the manifest. Without a manifest entry it is the bounding-box z extent of the template. Stand-ins are built at `length = 2·radius`, so their `s` is 1. A hull that is not in the catalogue uses radius 12.
5. Interpolation: STEP = 1/60 s. An ent is drawn at `cur − v·STEP·(1 − alpha)` with `alpha ∈ [0,1)`. The heading is lerped along the shortest arc from the heading stored at tick−1, but only when the ent was last drawn at exactly tick−1. Otherwise the current heading is used. Smoothing is skipped (snap) when the drawn position moves more than 3 000 units in one frame (jump-in, spawn).
6. Two render layers share one camera pose:
   - `far` (camera near 50, far 150 000): background cube, stars, belt dust, star, planets, clouds, atmospheres, rings, and props more than 11 000 units from the camera.
   - `near` (camera near `clamp(0.05·r, 0.3, 3)` with r = player hull radius, far 12 000): ships, fx, pods, belt rocks, and props within 11 000.
   - The far pass clears colour and depth. The near pass sets `clear = false` and `clearDepth = true`.
   - This avoids z-fighting across a 20 000-unit system without a logarithmic depth buffer, so custom shaders need no logdepth chunks. Draw order stays correct because everything in `far` except props lies below the flight plane.
7. Lighting:
   - One `PointLight` at the star, with `decay = 0` and `distance = 0`. Every object (planets on all sides of the star, stations, ships) gets the correct key direction from the star position, for the cost of one light.
   - A binary star adds a second PointLight at its companion, at half the intensity.
   - Plus one `HemisphereLight` (sky = palette.sky, ground = shade(palette.a, −0.7), intensity 0.25).
   - On medium and above, also `near.scene.environment = PMREM(sky cube)` with `environmentIntensity` 0.6, for PBR reflections on metal hulls.
   - **No shadows.** The star is the only light. Ship-on-ship shadows are smaller than a pixel at chase distance, and a 20 000-unit system would need cascaded maps. `renderer.shadowMap.enabled` stays false and no object sets `castShadow`.
   - The light count is fixed per tier. Flash lights are created up front with intensity 0, so an explosion never triggers a program recompile.
8. Renderer:
   - Created as `new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false })`. AA comes from post.
   - `outputColorSpace = T.SRGBColorSpace`.
   - `toneMapping = T.NeutralToneMapping`, exposure 1.0. Neutral keeps the hue of liveries, so 3D matches the 2D sprites (pillar 3). ACES and AgX shift or desaturate paint.
   - `info.autoReset = false`, clear colour `#05060a`.
9. Ownership: every geometry, material, texture and render target that WP-K creates is registered with `K.own(x)` and disposed by `dispose()`. Template geometry and materials from `ST.models` are never disposed by a view.
10. `Math.random()` is used only for visual jitter (flicker, spark spread). Anything that must look the same on every visit uses `ST.rng.stream(seed, ...)`: star field, nebula offsets, belt cells, ring textures and axial tilts.
11. Shared quality table `ST.view3d.QUALITY` (frozen):

| key | low | medium | high | ultra |
| --- | --- | --- | --- | --- |
| dpr (cap, also ≤ min(2, devicePixelRatio)) | 1 | 1.25 | 1.5 | 2 |
| post (composer) | false | true | true | true |
| bloom | 'off' | 'half' | 'full' | 'full' |
| aa | 'none' | 'fxaa' | 'smaa' | 'smaa' |
| msaa (scene target samples) | 0 | 0 | 0 | 4 |
| skyFace (cube face px) | 256 | 512 | 1024 | 1024 |
| env (PMREM from sky cube) | false | true | true | true |
| stars | 1500 | 3000 | 5000 | 8000 |
| twinkle | false | false | true | true |
| planetTex (equirect width) | 512 | 1024 | 2048 | 2048 |
| planetSeg (sphere width segments) | 32 | 48 | 64 | 96 |
| clouds / atmosphere shells | nearest 2 bodies | all | all | all |
| flare | false | true | true | true |
| particles (cap, smoke + sparks) | 600 | 1500 | 3000 | 5000 |
| fxScale (particles per effect) | 0.4 | 0.7 | 1.0 | 1.3 |
| bolts (instanced cap) | 128 | 256 | 512 | 512 |
| trailPoints (per ship, 0 = off) | 0 | 16 | 24 | 32 |
| beltRocks | 150 | 400 | 800 | 1200 |
| beltDust | 1500 | 3000 | 5000 | 8000 |
| rockSpin | false | true | true | true |
| flashLights | 0 | 1 | 2 | 2 |
| shipsFull (nearest ships drawn as models) | 8 | 14 | 24 | 40 |
| shields (shell pool) | 4 | 8 | 12 | 16 |
| calls (budget, scene passes only) | 120 | 180 | 260 | 350 |
| triangles (budget) | 250 000 | 500 000 | 900 000 | 1 500 000 |

12. Shared internal context `K`. `view3d.js` creates it and passes it to every part:

```js
K = {
  T, renderer, canvas,
  far:  { scene, camera },             // PerspectiveCamera fov 55, near 50, far 150000
  near: { scene, camera },             // PerspectiveCamera fov 55, near 0.3..3, far 12000 (same pose)
  q, tier,                             // current QUALITY row and its name
  opts: { grain: boolean, reducedMotion: boolean },
  seed, system, galaxy, palette,       // set by setSystem; palette = { a, b, c, sky } '#rrggbb'
  origin: { x: 0, y: 0 },              // floating origin (sim units)
  time: 0, dt: 0,                      // animation clock; dt = 0 while paused
  size: { w, h, dpr },                 // CSS px
  own(obj) → obj,                      // register for dispose (geometry/material/texture/target)
  toScene(x, y, out?, h = 0) → Vector3,
  entPos(id) → { x, y, heading, r } | null,   // interpolated, served by the ships part
  spawn(kind, params),                 // fx request bus → ST.view3dParts.fx
  shake(amount)                        // camera shake request (units), ignored when reducedMotion
}
```

Every part factory returns at least `{ setSystem(spec), update(frame), setTier(q), restore(), dispose(), stats() }`. Parts with nothing to do implement these as no-ops. `ST.view3dParts.fxShaders` is a data module, not a part. It has no `create`.

13. WP-K files, load order and size budget. Every file stays under 1 000 lines; the estimate is the planned size. The coordinator inserts the files marked "new" into the 0.4 loader list.

| order | file | status | estimate (lines) |
| --- | --- | --- | --- |
| 40 | `models.js` | 0.4 | 750 |
| 41 | `view3d-sky.js` | 0.4 | 520 |
| 42 | `view3d-planets.js` | 0.4 | 800 |
| 43 | `view3d-ships.js` | 0.4 | 750 |
| 43a | `view3d-fx-shaders.js` | new | 420 |
| 43b | `view3d-fx-particles.js` | new | 330 |
| 44 | `view3d-fx.js` | 0.4 | 680 |
| 45 | `view3d-post.js` | 0.4 | 380 |
| 46 | `view3d-hyper.js` | 0.4 | 330 |
| 46a | `view3d-cameras.js` | new | 450 |
| 47 | `view3d.js` | 0.4 | 850 |
| 48 | `ship-viewer.js` | 0.4 | 450 |

---

### ST.models (models.js)

Purpose: the only WP-K module that uses the network. It loads the v1 manifest and the GLB templates into one reference-counted cache shared by all StarTrader windows. It builds primitive stand-ins when files are missing and makes livery-tinted ship instances.

Public API:

```js
ST.models = {
  ROOT: '/3d/startrader/v1/',
  manifest() → Manifest | null,                 // 0.9 shape; null until loaded or when invalid
  load(signal?: AbortSignal) → Promise<Manifest | null>,   // manifest only; never rejects
  ship(hullId) → ShipTemplate,                  // sync; real template or stand-in; starts the GLB load
  prop(id) → PropTemplate,                      // sync; 'station-ring'|'station-base'|'gate'|'pod'|'asteroids'
  standIn(hullId) → ShipTemplate | null,        // null when three is missing
  acquire() → number,                           // refs after increment
  release() → number,                           // refs after decrement; 0 disposes everything
  stats() → ModelStats,
  // additions
  shipInfo(hullId) → ShipInfo,                  // pure data, works without three and without manifest
  preload(ids: string[]) → Promise<void>,       // 'ship:<hullId>' or prop id; never rejects
  instance(hullId, livery | null) → ShipInstance | null,
  propInstance(id, node?) → PropInstance | null,
  onChange(fn: (name) => void) → () => void     // fires when a real template replaces a stand-in
};
ShipInfo = { hullId, file: string | null, length, width, height,          // model metres
             hardpoints: { primary: [x,y,z][], secondary: [x,y,z][], turret: [x,y,z][] },
             engines: [x, y, z, radius][], lights: [x, y, z, 'red'|'green'|'white'|'amber'][],
             livery: { a, b, glow }, radius /* hull catalogue radius */, scale /* 2·radius/length */ };
ShipTemplate = { hullId, real: boolean, gen: number, root: Object3D, info: ShipInfo };
PropTemplate = { id, real: boolean, gen: number, root: Object3D, radius: number,
                 nodes: { [name]: { geometry, material, radius } } };   // asteroids: rock_0..rock_3
ShipInstance = { hullId, real, gen, root: Group, pivot: Group, model: Object3D, scale, radius,
                 engines: { pos: Vector3, r: number }[],   // pivot space (already × scale)
                 lights:  { pos: Vector3, color: string }[],
                 glow: Material,                           // per-instance clone of st_glow_engine
                 setLivery(livery | null), dispose() };
PropInstance = { id, root: Object3D, radius, real, dispose() };
ModelStats = { refs, gen, manifest: boolean, asked, loaded, failed, pending, standIns, liveries, names: string[] };
```

Rules:
1. URL: `url(name) = (root.AuraLazyAssets && AuraLazyAssets.versionedURL(ROOT + name)) || ROOT + name + '?v=' + encodeURIComponent(root.BUILD_VERSION || 'dev')`.
2. The manifest is fetched once per generation with `fetch(url('manifest.json'), { signal })`. GLBs use `{ cache: 'force-cache', signal }`. Every fetch has its own AbortController, which aborts after 20 000 ms. An external `signal` is chained to it: aborting the external signal aborts the fetch.
3. A manifest is valid only when `version === 1` and `ships` is an object. Otherwise `manifest()` stays null and every getter serves stand-ins. A failed manifest fetch clears the pending promise, so a later `load()` retries.
4. HTTP 409 calls a reload helper. It does at most 3 `location.reload()` per session, counted in `sessionStorage['aurago.startrader.version-reload']` and wrapped in try/catch. Any other non-OK status counts as a failure (`failed++`) and the stand-in stays.
5. At most 4 GLB loads run at once (FIFO queue). Each file loads at most once per generation. Parsing uses `new T.GLTFLoader().parseAsync(arrayBuffer, '')`. A result that arrives after a generation bump is disposed and dropped.
6. `ship(hullId)` returns synchronously.
   - With a loaded template it returns `{ real: true }`.
   - Otherwise it returns a cached stand-in (`real: false`) and queues `ship-<hullId>.glb`, when the manifest lists it or when no manifest has loaded yet.
   - When the template arrives, the stand-in is disposed and `onChange('ship:' + hullId)` fires. Listener errors are caught.
7. `shipInfo(hullId)` uses the manifest entry when there is one: lengths, hardpoints, engines, lights and livery. Otherwise it derives the same shape from the stand-in rules (rule 9). `livery` falls back to `ST.ships.defaultLivery(hullId)`, then to `{ a:'#d8d4c8', b:'#e0752d', glow:'#ffb060' }`.
8. Materials are matched by name. `name.split('.')[0]` must equal one of `st_hull, st_paint_a, st_paint_b, st_dark, st_metal, st_glass, st_glow_engine, st_glow_light` (GLTFLoader may add a suffix). At load time:
   - every material whose mesh geometry has a `color` attribute gets `vertexColors = true`;
   - glow materials get `toneMapped = true` and `emissiveIntensity` 2.5 (engine) or 1.5 (light), unless the GLB sets KHR_materials_emissive_strength;
   - `st_glass` gets `transparent = true`, `opacity = 0.85`, `depthWrite = false`.
9. Stand-in per hull, built at L = 2·radius:
   - class `fighter` (sparrow, wasp, corsair, stiletto, lancer): W = 0.85L, H = 0.18L;
   - class `freighter` (mule, drifter, packhorse, leviathan, argosy): W = 0.55L, H = 0.35L;
   - class `warship` (caravel, warden, marauder, bastion): W = 0.5L, H = 0.28L.
   - Engines: 1 when radius ≤ 11, 2 when radius ≤ 24, otherwise 3. Radius 0.09L, placed at z = −0.5L and spread evenly over x ∈ [−0.25W, 0.25W].
   - Lights: red at (+0.5W, 0, −0.1L), green at (−0.5W, 0, −0.1L), white at (0, 0.5H, −0.45L).
   - Parts are merged per material with `mergeGeometries`, so a stand-in has at most 5 meshes: `st_paint_a` hull box or wedge, `st_paint_b` dorsal stripe 0.25W wide, `st_dark` engine housings, `st_glass` canopy at z = +0.25L (fighters and warships only), `st_glow_engine` discs. No vertex colours.
   - All stand-ins of one hull share geometry and materials.
10. Prop stand-ins. Sizes are in model units and equal the manifest radius:
    - `station-ring`: torus R 60, tube 8, plus a hub cylinder and 4 spokes;
    - `station-base`: cluster of 5 boxes, radius 40;
    - `gate`: torus R 160, tube 14, plus 4 `st_glow_light` pads;
    - `pod`: box 3×3×4 with a glow stripe;
    - `asteroids`: nodes `rock_0..3`, icosahedra (detail 1) with vertices jittered ±25 % by an LCG seeded with the node index.
    - Asteroid node geometry is normalised to bounding radius 1 at load time, for real files and stand-ins alike. Node lookup matches name prefixes (`rock_0`, `rock_0_1`).
11. Livery cache:
    - key `hullId + '|' + gen + '|' + a + b + glow`;
    - entry `{ paintA, paintB, glowLight, refs }`: clones of the template materials with `color.set(a)` / `color.set(b)` (three's colour management converts sRGB hex to linear) and `emissive.set(glow)`;
    - `st_glow_engine` is cloned per instance, because its `emissiveIntensity` follows thrust, and also gets `emissive.set(glow)`;
    - all other materials stay shared with the template;
    - an entry is disposed when its refs reach 0 (materials only, never textures).
12. `instance(hullId, livery)`:
    - clones `template.root` (`clone(true)`, sharing geometry), swaps materials by name (rule 8), and wraps the result as `root → pivot → model` with `model.scale = scale`;
    - converts manifest engines and lights to pivot space (× scale);
    - `livery == null` uses `info.livery`;
    - `setLivery` swaps cache entries (release the old one, acquire the new one);
    - `dispose()` releases the livery refs, disposes the glow clone and detaches the instance. It is idempotent and does nothing when the instance's `gen` is older than the current one;
    - returns null without three.
13. `acquire()` / `release()`: refs never go below 0. At 0 the module disposes all templates, stand-ins and livery materials (geometry, materials and every texture slot of each material), clears the caches, sets `gen++` and keeps the listeners.
14. Nothing in this module throws on missing art, missing three or network errors. Every Promise resolves.

Uses: `ST.hulls.get`, `ST.ships.defaultLivery`.

---

### ST.view3dParts.sky (view3d-sky.js)

Purpose: the background nebula in the galaxy palette (baked to a cube), the star points, belt dust, the star body (emissive sphere, corona, flare) and the scene lights.

Public API (internal):

```js
ST.view3dParts.sky = { create(K) → SkyPart };
SkyPart = { setSystem(spec) → Promise<void>, update(frame), setTier(q), restore(), dispose(),
            stats() → { baked: boolean, face: number, stars: number },
            starScreen() → { x, y, visible } | null,     // for the flare, CSS px
            flashLights() → PointLight[] };              // lent to fx (addition, see API additions)
```

Rules:
1. Nebula shader on an inverted sphere (radius 5, BackSide, depthWrite false):
   - 5-octave fbm with domain warp, offset by a `vec3` from `ST.rng.stream(seed, 'sky', system.id)`;
   - a galactic band along a great circle tilted by `rng.range(−0.5, 0.5)` rad, width 0.22 rad, brightness ×2.2;
   - base colour `lin(palette.sky)·0.04`, clouds `mix(lin(a), lin(b), n2)·density·0.28`, highlights `lin(c)·pow(density, 3)·0.35`;
   - maximum linear luminance 0.4, which keeps it below the bloom threshold of 1.0.
2. Bake: on `setSystem` and after `restore()`, the nebula is rendered once with `T.CubeCamera(1, 10, new T.WebGLCubeRenderTarget(q.skyFace, { type: HalfFloatType }))`, and `far.scene.background = cubeRT.texture` is set. When `q.env` is true, also `near.scene.environment = pmrem.fromCubemap(cubeRT.texture).texture`. A governor tier change does not rebake. Face size and env are fixed at `setSystem` and change only with the next system or an explicit `setQuality`.
3. Stars: one `Points` with `q.stars` vertices on a sphere of radius 90 000.
   - Positions and colours come from `ST.rng.stream(seed, 'stars', galaxy.g)`, so all systems of a galaxy share one sky.
   - Colour temperature is picked from `#9bb0ff #cad7ff #fff4ea #ffd2a1 #ffad51` with weights 1, 2, 4, 3, 2.
   - Size 1–3.2 CSS px × dpr, `sizeAttenuation = false`, additive blending, depthWrite false.
   - Twinkle (when `q.twinkle`): `0.75 + 0.25·sin(time·(1.3 + phase·2.1) + phase·6.28)`.
   - The star group follows the camera position every frame (no parallax).
4. Belt dust (only when `system.belt` is set): a `Points` in `far` with `q.beltDust` points spread uniformly over the annulus `[r0, r1]` around the star, at `h ∈ [−420, −40]`. Size 1.6 px, colour `mix(#8a7a6a, palette.a, 0.25)`, opacity 0.5, seeded with `ST.rng.stream(seed, 'belt-dust', system.id)`.
5. Star:
   - It sits at sim (0, 0), or at the SimBody of kind `'star'` when the sim has one. Scene height `h = −(R + 150)` with `R = system.star.radius`, so the star lies below the flight plane.
   - Sphere: `MeshBasicMaterial` with colour `ST.planetArt.starColor(cls)` (falling back to `system.star.color`) × 8 (HDR, so it blooms). 64×32 segments.
   - Corona: a `Sprite` with a generated 256 px radial-gradient CanvasTexture, additive, size 6R, opacity 0.8, rotating slowly at 0.02 rad/s.
   - Binary: a companion at sim (2.5R, 0) with radius 0.6R. Its colour is `starColor(binary.cls)` when `binary` is an object, otherwise `shadeHex(color, −0.2)`.
6. Lights:
   - `PointLight(mix(starColor, '#ffffff', 0.7), 3.2, 0, 0)` at the star; the companion light has intensity 1.6;
   - `HemisphereLight` as in K.0 rule 7;
   - flash lights: `q.flashLights` × `PointLight(#ffd8a0, 0, 900, 2)`. Sky owns them and lends them to fx through `flashLights()`. They are created in `create` and in `setTier`; a tier change recompiles programs anyway.
7. Flare (when `q.flare`): 4 additive sprites in a screen-space group.
   - They sit along the line from the star's screen position through the screen centre, at t = 0.4, 0.7, 1.1, 1.5, with sizes 0.12, 0.06, 0.2, 0.09 of the viewport height.
   - Opacity `0.5·(1 − clamp(distFromCentre/0.8))`.
   - Hidden when the star is behind the camera or more than 20 % off screen. No depth readback.
8. Draw calls: background 1, stars 1, dust 1, star 2–4, flare 4. Total ≤ 11.

Uses: `ST.planetArt.starColor`, `ST.rng.stream`, `ST.util.mixHex`, `ST.util.shadeHex`, `ST.util.rgb`.

---

### ST.view3dParts.planets (view3d-planets.js)

Purpose: planets and moons (surface, clouds, atmosphere rim, rings); stations, asteroid bases and the gate as manifest props; and the instanced asteroid-belt rocks near the player.

Public API (internal):

```js
ST.view3dParts.planets = { create(K) → PlanetPart };
PlanetPart = { setSystem(spec) → Promise<void>, update(frame), setTier(q), restore(), dispose(),
               stats() → { bodies, textured, rocks, props },
               bodies() → { id, x, y, r, kind }[] };       // sim coordinates, for pick
```

Rules:
1. SimBody kinds:
   - `'star'` belongs to the sky part;
   - `'gate'` → `gate` prop;
   - `'station'` → `station-ring` prop;
   - `'asteroid'` → `rock_0` scaled to r, plus a `station-base` prop on top;
   - every other kind is a planet, looked up in `system.bodies` by `id` (seed, kind, rings, parent).
   - Positions are read from `sim.bodies` every frame, so orbital motion is supported.
2. Planet:
   - a sphere of radius `r = SimBody.r` at scene height `h = −(r + 60)`, so its top is 60 units below the flight plane and ships pass over it;
   - one shared `SphereGeometry(1, q.planetSeg, q.planetSeg/2)` per tier, scaled by r;
   - axial tilt `ST.rng.stream(seed, 'tilt', body.id).range(−0.35, 0.35)` around X;
   - spin 2π/300 rad/s, frozen while paused.
3. Surface material: a custom `ShaderMaterial` with uniforms `map`, `emissiveMap`, `lightPos` (star in view space) and `ambient` = 0.04.
   - `diff = smoothstep(−0.08, 0.3, dot(N, L))`;
   - `col = map·(ambient + diff·lightColour) + emissive·(1 − smoothstep(−0.05, 0.2, dot(N,L)))·1.6`, so city lights show only on the night side;
   - ocean and ice get Blinn specular where `map` luminance is below 0.25, exponent 40, strength 0.25.
4. Textures:
   - `tex = ST.planetArt.texture(body, size)` with `size = q.planetTex` for dockable bodies and for the 3 bodies nearest the arrival point, and `q.planetTex/2` for all others;
   - each becomes a `CanvasTexture` with `colorSpace = SRGBColorSpace` and `anisotropy = min(4, max)`;
   - generation is spread out: one body per `update()` frame, nearest body first;
   - until a body is textured, it is drawn in the flat colour from the kind table (rule 6).
5. Clouds and atmosphere:
   - Clouds (when `tex.clouds` exists and the kind is not gasgiant): a shell at 1.025r with alpha from the cloud canvas, lit with the same diff term, spinning 1.15× faster than the surface, depthWrite false.
   - Atmosphere: a shell at 1.07r, FrontSide, additive, depthWrite false, `alpha = pow(1 − dot(N, V), 3)·smoothstep(−0.2, 0.4, dot(N, L))·k`. Colour and strength k come from rule 6.
   - On low, clouds and atmosphere exist only for the 2 bodies nearest the player, re-evaluated every 2 s.
6. Body kind table (atmosphere colour, k, flat colour):

| kind | atmo | k | flat |
| --- | --- | --- | --- |
| terran | #7fb8ff | 1.0 | #4f7a5a |
| ocean | #6fa8ff | 1.1 | #2d5e8e |
| desert | #ffc08a | 0.7 | #c89a60 |
| jungle | #9fe0a0 | 0.9 | #3f7a3a |
| ice | #cfe8ff | 0.8 | #c8dcea |
| tundra | #b8d0e8 | 0.7 | #8a9a90 |
| lava | #ff6a3a | 1.2 | #5a2a1a |
| barren | — | 0 | #7a756e |
| toxic | #c8ff5a | 1.0 | #8a9a3a |
| gasgiant | #ffd9a0 | 0.6 | #c8a070 |
| city | #a0c8ff | 1.0 | #6a6a78 |

7. Rings (when `body.rings` is truthy):
   - inner and outer radius from the object (`inner`, `outer` × r), defaulting to 1.4r and 2.3r;
   - tilt 0.25 rad;
   - `RingGeometry(1, outer/inner, 128)` with a radial 1×512 CanvasTexture painted from `ST.rng.stream(seed, 'rings', body.id)` (bands, gaps, alpha);
   - lit on both sides by `0.3 + 0.7·|dot(N, L)|`, DoubleSide, depthWrite false.
8. Props (sizes in sim units):
   - station: scale = SimBody.r / prop.radius, `h = −0.3·SimBody.r`, rotation.y advancing at 0.05 rad/s;
   - gate: scaled so its radius is `SimBody.r || 160`, upright (ring plane vertical), `h = 0`, ring normal pointing radially away from the star;
   - pod and asteroid base: as in rule 1;
   - props move between `far` and `near` at 11 000 units from the camera, with 500 units of hysteresis.
9. Belt rocks:
   - the annulus is divided into cells of 600×600 sim units. Each cell holds `n = rng.irange(0, 4)` rocks from `ST.rng.stream(seed, 'belt', system.id, cx, cy)`;
   - scale 4–40 (1 % of rocks at 60–90), `h ∈ [−400, −30]`, random rotation, spin 0.05–0.4 rad/s;
   - cells within 4 200 units of the player are drawn. They are refilled when the player has moved 1 000 units since the last fill, up to `q.beltRocks` instances;
   - one `InstancedMesh` per rock node (4 draw calls). Instance matrices are rewritten every frame only when `q.rockSpin`.
10. Bodies whose projected radius is below 2 px skip clouds, atmosphere and rings and draw only the surface.
11. Draw calls: ≤ 4 per visible planet + 4 for rocks + about 6 per prop. Planned triangles for planets at high: ≤ 80 000.

Uses: `ST.planetArt.texture`, `ST.rng.stream`, `ST.models.prop`, `ST.models.propInstance`, `ST.util.rgb`.

---

### ST.view3dParts.ships (view3d-ships.js)

Purpose: one pooled, livery-tinted model per visible ent, with interpolation, banking, engine plumes, trails, nav lights, damage smoke and dots at long range.

Public API (internal):

```js
ST.view3dParts.ships = { create(K) → ShipPart };
ShipPart = { setSystem(spec), update(frame), onEvent(ev), setTier(q), restore(), dispose(),
             stats() → { ships, full, dots, pooled, standIns, trails },
             entPos(id) → { x, y, heading, r } | null,          // interpolated sim coords
             list() → { id, x, y, r, role }[] };                 // drawn ents (pick)
```

Rules:
1. Every frame, for each `ent` in `sim.ents`, the part takes `inst = map.get(ent.id)`. If there is none, it takes one from `pool[hull]` (reapplying the livery) or calls `ST.models.instance(hull, ent.livery || ST.ships.defaultLivery(hull))`.
   - Instances of ents that no longer exist go back to their pool, hidden, up to 6 per hull. The rest are disposed.
   - On `onChange('ship:<hull>')`, every instance of that hull is rebuilt at its next update.
2. Placement uses interpolation rule K.0-5, heading rule K.0-3 and `h = 0`. Cloaked non-player ents are hidden. A cloaked player is drawn with a fresnel shimmer override (opacity 0.25, colour #9fdcff).
3. LOD: ents are sorted by camera distance. The nearest `q.shipsFull` ents whose projected length is at least 6 px are drawn as models. The rest are dots: one shared `Points`, colour = livery glow, size 3 px, additive. Ents more than 12 000 units from the camera are not drawn (the HUD still marks them).
4. Thrust: `thr = ent.thr` (0..1). When the sim does not provide it, the estimate is `clamp(Δ|v|/(stats.accel·dt), 0, 1)`, smoothed with τ = 0.15 s.
   - Engine glow: `inst.glow.emissiveIntensity = 1.2 + 2.0·thr`.
   - Plume per engine: one global `InstancedMesh` of an open cone (8 segments) with an additive ShaderMaterial. Instance colour = glow × (0.35 + 1.4·thr) × (1.4 in cruise or boost, else 1). Boost also mixes the colour 40 % toward white.
   - Plume length `re·(1.5 + 10·thr)·(cruise ? 1.8 : 1)`, width `re·(1 + 0.3·thr)`, flicker ±6 % at 30 Hz.
   - Disabled ents have no plume and glow 0.2.
5. Trails (when `q.trailPoints > 0`):
   - each model ship keeps a ring buffer of its engine centroid in sim coordinates, sampled every 0.05 s (0.1 s in cruise);
   - all trails are rebuilt every frame into one dynamic camera-facing ribbon geometry with additive vertex colours (glow × 0.6), alpha fading linearly to 0 and width `0.5·Σre·max(0.2, thr)`;
   - one draw call, rebased on the floating origin every frame.
6. Nav lights from `inst.lights`: one global `Points`, size `max(1.5 px, projected 0.06·length)`, additive, HDR ×4.
   - Colours: red #ff3030 and green #30ff60 are steady. White #ffffff strobes for 80 ms every 1.0 s. Amber #ffb040 blinks at 0.5 Hz, on for 0.5 s.
   - Disabled ents: all lights off.
7. Damage smoke goes through `K.spawn('smoke', ...)` at a random point within 0.4r:
   - `hp/maxHp < 0.5`: 6/s;
   - below 0.25: 14/s plus sparks at 4/s;
   - disabled ents: sparks at 8/s plus a blue ion-arc flicker (spark frame tinted #7fd0ff).
8. Events:
   - `explode` hides the instance at once (fx draws the blast);
   - `jumpout` scales the instance along z to 0 over 0.25 s, then hides it;
   - `jumpin` grows it from z-scale 0 to 1 over 0.25 s;
   - both jump events call `K.spawn('warp', { x, y, r })`.
9. Draw calls: about 8 per model ship (one per material), plus 1 each for plumes, trails, nav lights and dots.

Uses: `ST.models.instance`, `ST.models.onChange`, `ST.ships.defaultLivery`, `ST.hulls.get`, `ST.sim.player`.

---

### ST.view3dParts.fxShaders (view3d-fx-shaders.js)

Purpose: a pure data and generator module. It holds the GLSL source of every custom fx material and builds the generated canvas fallbacks for the particle atlas and the explosion flipbooks. It keeps `view3d-fx.js` and `view3d-fx-particles.js` well under the line limit.

Public API (internal):

```js
ST.view3dParts.fxShaders = {
  NOISE: string,                                  // GLSL chunk: float hash12(vec2), float noise2(vec2), float fbm3(vec2)
  axial:    { vertex: string, fragment: string }, // bolts; beams prepend '#define ST_BEAM 1\n' to both
  flipbook: { vertex: string, fragment: string }, // instanced camera-facing quads with per-instance atlas cell
  shell:    { vertex: string, fragment: string }, // shield shell (fresnel + travelling ring)
  ring:     { vertex: string, fragment: string }, // explosion shock ring (instanced flat annulus)
  points:   { vertex: string, fragment: string }, // particle Points sampling a 3×3 atlas cell
  fallbackParticles() → HTMLCanvasElement | null,                       // 3×3 atlas, 128 px cells
  fallbackFlipbook(sheetId: 'fx-explosion-a'|'fx-explosion-b', palette: { a, b, c, sky })
    → HTMLCanvasElement | null                                          // 4×4 flipbook, 128 px cells
};
```

Rules:
1. The file only defines strings and two functions. At load time it touches neither `AuraDriftThree` nor `document`, so the no-three vm load works. It has no `T3()` accessor.
2. The shader strings are written for `T.ShaderMaterial` (three adds the version header, precision and the built-in uniforms and attributes). They have no `#version` line, no `#include <logdepthbuf_*>` and no `#include` chunks at all. Each `vertex` and `fragment` string contains `void main`.
3. Attribute and uniform names are part of the contract, because fx and particles bind them:
   - `axial`: attributes `iPos` (vec2, scene xz), `iDir` (vec2, unit), `iLen` (float), `iWid` (float), `iCol` (vec3, linear); uniforms `uTime`, `uCore` (5.0). The quad is stretched along `iDir` and turned around that axis to face the camera. The core profile is `exp(−(4·u)²)·uCore + exp(−(1.6·u)²)` across the width (u ∈ [−1, 1]) with soft caps over the last 15 % of the length. With `ST_BEAM`, the result is multiplied by `0.6 + 0.8·fbm3(vec2(v·12 − uTime·9, u·2))`.
   - `flipbook`: attributes `iPos` (vec3), `iSize` (float), `iFrame` (float), `iAlpha` (float); uniforms `map`, `uGrid` (vec2 cols, rows). Cell = `floor(iFrame)` read row-major from the top-left. Premultiplied alpha output with additive blending.
   - `shell`: uniforms `uColor` (vec3), `uT` (0..1), `uHitDir` (vec3, object space, unit). `alpha = (pow(1 − |dot(N,V)|, 2)·0.35 + exp(−(d − 1.4·uT)²/0.02))·(1 − uT)`, where `d = acos(dot(normalize(pos), uHitDir))`.
   - `ring`: attributes `iPos` (vec3), `iRad` (float), `iT` (float); uniform `uColor`. The annulus band lies at `0.85..1.0` of `iRad`, `alpha = (1 − iT)·smoothstep(0.85, 0.93, rr)·(1 − smoothstep(0.97, 1.0, rr))`.
   - `points`: attributes `aSize` (float, sim units), `aCol` (vec4 rgb + alpha), `aFrame` (float); uniforms `map`, `uScale` (CSS px per unit at depth 1, set from the camera and canvas height), `uDpr`. `gl_PointSize = aSize·uScale·uDpr/−mvPosition.z`, clamped to [1, 256].
4. `fallbackParticles()` returns null when `root.document` is missing. Otherwise it returns a new 384×384 canvas in the frame order of the particles part rule 3:
   - 0 small white radial dot;
   - 1 soft glow;
   - 2 and 3 two noisy grey smoke puffs, seeded by an LCG with seed 2 and 3;
   - 4 thin ring;
   - 5 four-point star;
   - 6 bright disc with a halo;
   - 7 horizontal streak;
   - 8 thick ring.
5. `fallbackFlipbook(sheetId, palette)` returns null without `document`. Otherwise it returns a new 512×512 canvas with 16 frames. Frame i (t = i/15) is a radial gradient with radius `0.15 + 0.8·t` of the cell. Its colour runs from white (t < 0.2) through `palette.c` to smoke grey `#3a3632`, with alpha `1 − t^1.5`. `fx-explosion-b` adds a second, lagging ring at 0.7× radius.
6. The generators are deterministic (no `Math.random()`), so fallback visuals look the same on every run. Callers wrap the canvas in a `CanvasTexture`, register it with `K.own` and cache it per system and palette.
7. The file stays under 450 lines.

Uses: none.

---

### ST.view3dParts.particles (view3d-fx-particles.js)

Purpose: a CPU-simulated particle pool, drawn as two `Points` batches (alpha-blended smoke and additive sparks), where each particle samples one atlas cell.

Public API (internal):

```js
ST.view3dParts.particles = { create(K) → ParticlePart };
ParticlePart = { emit(p: { x, y, h?, vx?, vy?, vh?, life, size, grow?, color, frame, add: boolean, drag? }) → void,
                 burst(kind: 'sparks'|'smoke'|'debris'|'glow', x, y, count, opts?) → void,
                 setAtlas(sheet | null), update(frame), setTier(q), restore(), dispose(),
                 stats() → { live, cap } };
```

Rules:
1. Capacity is `q.particles`: 40 % for the alpha batch (smoke, debris) and 60 % for the additive batch (sparks, glow). A full pool overwrites its oldest particle.
2. Integration per frame: `p += v·dt`, `v *= exp(−drag·dt)` (drag defaults to 0.8), `size += grow·dt`. Alpha is `(1 − age/life)²` for sparks and `sin(π·age/life)` for smoke. No integration while paused.
3. Atlas: `fx-particles` (3×3) and `fx-debris` (3×3) from `ST.art.sheet`, with an assumed frame order (see Requests):
   - particles: 0 spark, 1 glow, 2 smoke a, 3 smoke b, 4 shield ripple, 5 impact star, 6 warp flash, 7 streak, 8 ring;
   - debris: 0–8 hull fragments.
   - Until the sheets are loaded, the part uses `ST.view3dParts.fxShaders.fallbackParticles()`. `ST.art.onChange` triggers `setAtlas`.
4. Materials are `ShaderMaterial`s built from `fxShaders.points`.
5. Positions are stored in sim coordinates plus height `h` and rebased on the floating origin when they are written to the buffers. Each batch gets one `DynamicDrawUsage` attribute update per frame.

Uses: `ST.art.sheet`, `ST.art.image`, `ST.art.onChange`. Internal: `ST.view3dParts.fxShaders.points`, `.fallbackParticles`.

---

### ST.view3dParts.fx (view3d-fx.js)

Purpose: bolts, beams, missiles, mines, muzzle flashes, impacts, shield shells, explosions (flipbooks, particles, flash light, shock ring), warp flashes and cargo pods. The GLSL and the generated fallbacks live in `view3d-fx-shaders.js`.

Public API (internal):

```js
ST.view3dParts.fx = { create(K) → FxPart };
FxPart = { setSystem(spec), update(frame), onEvent(ev), spawn(kind, params), setTier(q), restore(), dispose(),
           stats() → { bolts, beams, missiles, mines, shells, blasts, pods, particles } };
// spawn kinds: 'smoke' | 'sparks' | 'warp' | 'impact' | 'blast' — params { x, y, r?, h?, color? }
```

Rules:
1. Bolts (`shot.kind === 'bolt'`):
   - one `InstancedBufferGeometry` quad with a ShaderMaterial built from `fxShaders.axial`, additive, `uCore` 5;
   - length `max(14, |v|·0.035)`, width 2.2, `color = shot.color || '#ffcc66'`;
   - interpolated like ents (K.0-5);
   - at most `q.bolts`, newest first; one draw call.
2. Beams (`kind === 'beam'`):
   - the same axial billboard with `ST_BEAM` defined, in a second instanced mesh. Each beam starts at (x, y) and runs along `heading` for `shot.len || 600`, with width `3 + 1·sin(time·40)` and scrolling noise;
   - while the beam is alive, `K.spawn('sparks', end)` runs at 3/s and a glow particle sits at the end point.
3. Missiles: an instanced cone (length 6, radius 0.7, 1 draw call), one glow particle per frame, and smoke at 30/s (12/s on low) with life 1.2 s and grow 6/s.
   Mines: an instanced icosahedron (r 3, 1 draw call), emissive red blinking at 2 Hz.
4. Muzzle flash: every shot id above `lastShotId` emits a glow particle at the shot origin (size 10, life 0.06 s, shot colour, additive).
5. A `hit` event with `shield === false` gives an impact flipbook (particles frame 5, size 3 + dmg·0.2, life 0.18 s), `round(8·fxScale)` sparks, and `K.shake(min(3, dmg·0.05))` when the target is the player.
   A `shield` event, or a `hit` with `shield === true`:
   - takes a shell from a pool of `q.shields`: a shared `IcosahedronGeometry(1, 3)` scaled to `(1.25r, 0.6r, 1.25r)` around the target;
   - each shell has its own ShaderMaterial from `fxShaders.shell`, with `uHitDir` = the direction from the target to the hit point in object space and `uT = age/0.5`;
   - colour `mix(#6ad0ff, glow, 0.3)`, life 0.5 s;
   - further hits on the same target during the shell's life restart it.
6. `explode` event (hull from the event, otherwise from the ent cache). Size class `cls = hull.size`.
   - Flipbook: `fx-explosion-b` when cls = 4 (capital), otherwise `fx-explosion-a`. 16 frames (4×4) over 0.9 s (1.6 s for capitals). Billboard size `r·(cls ≥ 3 ? 4.5 : 3.5)`.
   - Capitals add 3 delayed secondary blasts at 0.25, 0.55 and 0.9 s, at random points within 0.8r, at 0.6× size.
   - Particles × fxScale: sparks 40 (capitals 160), debris 12 (40), smoke 8 (30).
   - Flash: a free flash light from `sky.flashLights()` at h = 20, intensity `30·cls`, decaying to 0 over 0.25 s (none on low).
   - Shock ring: from a pool of 8 instanced flat rings (one `InstancedMesh`, `fxShaders.ring`), additive, radius 0 → 6r over 0.6 s.
   - Shake: `K.shake(min(6, 40·cls/max(1, dist/100)))`.
   - Flipbooks are drawn as instanced quads (`fxShaders.flipbook`), one draw call per sheet, with cell geometry from `ST.art.sheet(id)` (`cols`, `rows`). When the sheet is not loaded, the canvas from `fxShaders.fallbackFlipbook(id, K.palette)` is used. It is generated once per system and swapped for the real sheet on `ST.art.onChange`.
7. Warp (`jumpin`, `jumpout`): particles frame 6 at 4r, life 0.4 s, colour palette.c, plus streak particles (frame 7) along the heading.
8. Pods (`sim.pods`): one `InstancedMesh` from `prop('pod')` (a stand-in box until the real file loads), scale 1, spin 0.8 rad/s, plus a blinking amber glow particle every 1.0 s. A `scoop` event gives a glow burst of size 12.
9. Draw calls: ≤ 2 (bolts, beams) + 2 (missiles, mines) + 2 (flipbooks) + 1 (rings) + 1 (pods) + `q.shields` + 2 (particles).

Uses: `ST.art.sheet`, `ST.art.onChange`, `ST.hulls.get`, `ST.models.prop`. Internal: `ST.view3dParts.fxShaders`, `ST.view3dParts.particles`, `SkyPart.flashLights`.

---

### ST.view3dParts.post (view3d-post.js)

Purpose: the EffectComposer pipeline (far RenderPass, near RenderPass, UnrealBloom, grade, OutputPass, SMAA/FXAA), plus the direct two-pass draw used on low.

Public API (internal):

```js
ST.view3dParts.post = { create(K) → PostPart };
PostPart = { enabled: boolean, render(), resize(w, h, dpr), setTier(q), setGrade(palette, opts),
             uniforms() → { uFlash, uFlashColor, uWarp, uDamage }, swapScene(scene | null, camera | null),
             restore(), dispose(), stats() → { passes: string[], bloom, aa } };
```

Rules:
1. `q.post === false` (low): `render()` runs `renderer.setRenderTarget(null); renderer.clear(); render(far); renderer.clearDepth(); render(near)`. No grade, grain or AA. The renderer applies tone mapping.
2. `q.post === true`:
   - scene target `new T.WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: q.msaa })`;
   - `RenderPass(far.scene, far.camera)`, then `RenderPass(near.scene, near.camera)` with `clear = false` and `clearDepth = true`;
   - `UnrealBloomPass(Vector2(w, h), strength, 0.55, 1.0)` with strength 0.7 for full bloom, or 0.875 for half bloom (where `setSize` is halved);
   - then the grade `ShaderPass`, then `OutputPass`, then `SMAAPass()` (smaa) or `FXAAPass()` (fxaa).
   - Any constructor error sets `enabled = false` and falls back to rule 1.
3. The grade shader works in linear space before OutputPass, in this order:
   - `luma = dot(c, (0.2126, 0.7152, 0.0722))`;
   - saturation `c = mix(vec3(luma), c, 1.08)`, contrast 1.04 around 0.18;
   - lift `c += lin(palette.a)·0.02·(1 − smoothstep(0, 0.5, luma))`;
   - highlight tint `c *= mix(vec3(1), 1 + 0.06·(lin(c) − mean(lin(c))), smoothstep(0.4, 1.5, luma))`;
   - vignette `v = length((uv − 0.5)·vec2(aspect, 1)) / (0.5·length(vec2(aspect, 1)))`, `c *= 1 − 0.32·smoothstep(0.45, 1.0, v)`;
   - damage `c = mix(c, vec3(c.r·1.2 + 0.08, c.g·0.6, c.b·0.6), uDamage·smoothstep(0.55, 1.0, v))`;
   - warp: a radial zoom blur with 8 taps toward the centre, strength `uWarp·0.06`, only when `uWarp > 0.001`;
   - flash `c = mix(c, uFlashColor·1.5, uFlash)`;
   - grain `c += (hash(uv·res + seed) − 0.5)·uGrain·(0.35 + luma)` with `uGrain = opts.grain ? 0.04 : 0`. The seed is frozen under `reducedMotion`.
4. view3d drives `uDamage`: it rises by `4·dmg/maxHp` on each hit to the player (capped at 1, halved under reducedMotion) and decays at 1.5/s.
5. `swapScene(scene, camera)` points the far pass at the hyper scene and disables the near pass. `swapScene(null)` restores both.
6. `resize` calls `composer.setPixelRatio(dpr)` and `setSize(w, h)`. Only view3d's `commitSize` calls it.
7. `restore()` drops and rebuilds the composer after a context restore. `dispose()` disposes every pass, the composer and both targets.

Uses: `ST.util.rgb`.

---

### ST.view3dParts.hyper (view3d-hyper.js)

Purpose: the hyperspace sequence of spool, flash, palette tunnel, flash and arrival. It takes about 3 s and is returned as a Promise.

Public API (internal):

```js
ST.view3dParts.hyper = { create(K, post) → HyperPart };
HyperPart = { start(opts: HyperOpts) → Promise<void>, update(dt), active: boolean, phase: string,
              restore(), dispose() };
HyperOpts = { duration?: number /* default 3.0 */, palette?: { a, b, c, sky }, mid?: () => void };
```

Rules:
1. Timeline for D = 3.0 (scaled when `duration` is set). Progress comes only from `update(dt)`, with dt clamped to 0.1.
   - 0.00–0.45 `spool`: `uWarp` 0 → 1, FOV 55 → 85 (smoothstep), shake 1.5.
   - 0.45–0.60 `flash`: `uFlash` 0 → 1 with colour `lin(palette.c)`.
   - At 0.55 the view switches to the tunnel: `post.swapScene(hyperScene, hyperCam)`.
   - 0.60–2.40 `tunnel`: `uFlash` 1 → 0 by 0.80. Tunnel speed ramps from 2 to 14. Camera roll 0.6 rad/s. `opts.mid()` is called once at 1.50, with errors caught.
   - 2.40–2.60: `uFlash` 0 → 1. At 2.50 `post.swapScene(null)`.
   - 2.60–3.00 `arrive`: `uFlash` 1 → 0, FOV 85 → 55, `uWarp` 1 → 0. The Promise resolves at D.
2. Tunnel:
   - an open `CylinderGeometry(30, 30, 1200, 48, 1, true)`, BackSide, with the camera on its axis;
   - `streaks = pow(noise(vec2(uv.y·48, uv.x·6 − t·speed)), 6)`;
   - `col = mix(lin(a), lin(b), noise2)·0.6 + lin(c)·streaks·3` (HDR);
   - an end-glow disc sprite in palette.c at ×6.
3. Without post (low), flash and fades use a full-screen NDC quad in the near scene (depthTest false, renderOrder 9999). `uWarp` has no effect on low.
4. reducedMotion: D = 1.2. Fade to `palette.sky·0.5` over 0.4 s, hold for 0.4 s with `mid` at 0.6, then fade back over 0.4 s. No tunnel motion, FOV change, roll or shake.
5. `start` while a sequence is active returns the running Promise. `dispose()` resolves any pending Promise at once.

Uses: `ST.util.rgb`.

---

### ST.view3dParts.cameras (view3d-cameras.js)

Purpose: chase, free-look and cinematic camera shots, with smooth transitions and shake, plus the canvas drag and wheel listeners for free look.

Public API (internal):

```js
ST.view3dParts.cameras = { create(K) → CameraPart };
CameraPart = { set(mode, opts) → Promise<void>, update(frame), attach(canvas), detach(), setTier(q),
               dispose(), state() → { mode, fov, shot: string | null } };
// mode: 'chase' | 'free' | 'orbit' | 'launch' | 'dock' | 'jumpout' | 'jumpin'
// opts: { target?: entId | bodyId, duration?: number }
```

Rules:
1. Chase is the default. Let r be the player radius and |v| the speed.
   - `D = 6r + 45` (×1.25 in cruise), `H = 0.32·D + 6`.
   - Look point = ship position + forward·(2r + min(220, 0.35·|v|)).
   - Camera yaw follows the heading with τ = 0.18 s. The position spring is critically damped with ω = 6/s.
   - Camera roll = 0.35 × ship bank.
   - FOV 55, rising to 63 in cruise with τ = 0.4 s.
   - reducedMotion: no roll and no FOV change.
2. Drag (`pointerdown` with button 2, or button 0 in `free`):
   - yaw/pitch offsets of 0.005 rad/px, pitch clamped to [−0.35, 1.2] rad;
   - in chase, the offsets spring back over 0.8 s after 1.5 s without input;
   - wheel zoom ×[0.5, 3] in 10 % steps, handled only in `free` and `chase`;
   - `contextmenu` on the canvas is prevented;
   - listeners are attached to the canvas only, with pointer capture during a drag.
3. `free`: orbits the player at the chase distance with persistent offsets, until `set('chase')`.
4. `orbit`: circles the target at elevation 18° and 0.25 rad/s, at radius `max(8r, 120)` for an ent or `2.4·body.r` for a body. It resolves after `duration`. Without a duration it resolves at once and keeps orbiting.
5. Shots. Each one ends with a transition back to chase.
   - `launch` (4.0 s): orbits the launch body, starting at the body→ship angle + 150° and sweeping 80° at elevation 14°.
   - `dock` (3.0 s): orbits the dock body at 1.6·body.r.
   - `jumpout` (2.0 s): the camera freezes in its pose and looks at the ship.
   - `jumpin` (2.0 s): the camera starts 10r ahead of the ship, 30° to the side, looking back.
6. A transition between any two poses lerps the position and slerps the quaternion with a smoothstep over 1.2 s (0.35 s under reducedMotion). Under reducedMotion, every shot becomes a 0.35 s cut and resolves then.
7. Shake: offset `amp·(noise3(time·25))`. `amp` decays with τ = 0.4 s, is capped at 8 units, and is off under reducedMotion.
8. Both cameras (`far`, `near`) copy the same pose and FOV every frame. Only their near and far planes differ.
9. `set()` during a running shot resolves the old Promise at once.

Uses: none outside WP-K. Sim data is read through `K.entPos` and the planets part.

---

### ST.view3d (view3d.js)

Purpose: the public 3D View. It creates the renderer and owns the parts, the quality tiers and the governor, pick and project, resize, context loss and dispose.

Public API:

```js
ST.view3d = {
  create(opts: View3dOpts) → View | null,
  QUALITY,                                   // K.0 rule 11 (addition)
  supported() → boolean,                     // WebGL2 or WebGL context obtainable (addition)
  math: {                                    // pure, DOM-free (addition)
    toScene(x, y, ox, oy) → [X, Y, Z],       // [x − ox, 0, −(y − oy)]
    rotY(heading) → number,                  // heading + π/2
    hullScale(radius, modelLength) → number, // 2·radius / modelLength (modelLength ≤ 0 → 1)
    chase(radius, speed, cruise) → { dist, height, ahead },
    interp(x, vx, alpha) → number            // x − vx·(1/60)·(1 − alpha)
  }
};
View3dOpts = { parent: HTMLElement, settings: Settings /*0.11*/, seed: string,
               onContextLost?: () => void, onContextRestored?: () => void, onTier?: (tier) => void };
View = {
  kind: '3d', canvas: HTMLCanvasElement,
  setSystem(spec: { world, sim, galaxy, system }) → Promise<void>,
  render(frame: RenderFrame) → void,
  resize(w, h, dpr) → void,                  // CSS px; reallocation deferred
  setQuality(q: 'auto'|'low'|'medium'|'high'|'ultra') → void,
  hyper(opts?: HyperOpts) → Promise<void>,
  camera(mode, opts?) → Promise<void>,       // see ST.view3dParts.cameras
  pick(x, y) → { kind: 'ent'|'pod'|'body', id } | null,      // CSS px relative to the canvas
  project(x, y) → ScreenPoint,               // addition
  projectEnt(id) → ScreenPoint | null,       // addition: interpolated ent position
  setOptions(o: { grain?, reducedMotion? }) → void,          // addition
  stats() → ViewStats,
  dispose() → void
};
RenderFrame = { sim: Sim | null, world: World, alpha: number, dt: number, events: SimEvent[], paused: boolean };
ScreenPoint = { x, y, visible /* in front of camera */, onScreen, dirX, dirY /* unit vector from centre */, scale /* CSS px per sim unit */ };
ViewStats = { kind: '3d', calls, triangles, points, tier, fps, frameMs, lost: boolean, camera: string,
              ships, particles, standIns, hyper: boolean };
```

`math.chase(radius, speed, cruise)` returns `dist = (6·radius + 45)·(cruise ? 1.25 : 1)`, `height = 0.32·dist + 6`, `ahead = 2·radius + min(220, 0.35·speed)`.

Rules:
1. `create` returns null when:
   - `AuraDriftThree` or `T.WebGLRenderer` is missing;
   - any of the factories `sky, planets, ships, particles, fx, post, hyper, cameras` is missing, or `ST.view3dParts.fxShaders` is missing;
   - the renderer constructor throws or `getContext()` returns null;
   - the unmasked renderer string from `WEBGL_debug_renderer_info` matches `/swiftshader|llvmpipe|software/i` while `settings.quality === 'auto'`. In this case the renderer is disposed and `forceContextLoss()` is called before returning.
   - Otherwise it creates the canvas (`className = 'stt-view-canvas stt-view3d'`, sized only by CSS), appends it to `opts.parent`, calls `ST.models.acquire()` and builds K and the parts.
2. Tier: `quality === 'auto'` starts a governor at `'high'`. An explicit tier locks it. The governor is Aura Drift's:
   - 2 s windows; a window is slow when avg > 0.022 s, fast when avg < 0.0176 s and p95 < 0.020 s;
   - 2 slow windows step down, 3 fast windows step up;
   - 12 s cooldown after each change;
   - after a step down, the tier that was left is blocked for 60 s, doubling each time up to 960 s.
   - It samples `frame.dt` only when not paused, not in hyper, not lost, and not within 1 s after `setSystem`.
   - Each tier change calls `onTier(tier)`.
3. Order of a tier change (no black frames):
   - the parts' `setTier(q)` and `post.setTier(q)`, then one warm-up render into the old buffer, then `applied.dpr = min(size.dpr, q.dpr, 2)`, then `sizeDirty` is set.
   - Sky face, env and planet texture sizes do not change on a governor change, only on `setSystem` or an explicit `setQuality`.
4. `resize(w, h, dpr)` clamps the size to at least 320×240, stores it, updates the camera aspects and sets `sizeDirty` when w, h or the effective dpr changed. `commitSize()` runs inside `render`, right before drawing: `post.resize`, `renderer.setPixelRatio`, `renderer.setSize(w, h, false)`.
5. `setSystem(spec)`:
   - cancels any running build (token);
   - clears ships, fx, particles and props, and sets `K.seed/system/galaxy` and `K.palette = galaxy.palette`;
   - preloads the models of the hulls in `spec.sim.ents` and the props of the system (`ST.models.preload`);
   - bakes the sky and places the star, planet placeholders and props;
   - resolves after the bake (at most 2 frames). Planet textures keep streaming afterwards.
6. `render(frame)`:
   - returns at once when disposed, lost, or `size.w == 0`;
   - `dt = clamp(frame.dt, 0, 0.1)`, `K.dt = frame.paused ? 0 : dt`, `K.time += K.dt`;
   - dispatches events to ships, fx, cameras and post (damage);
   - sets `K.origin` to the interpolated player position, or to the camera focus when there is no player;
   - updates in this order: ships, planets, cameras, sky (follows the camera, flare), fx, particles, hyper;
   - then runs the governor, `commitSize`, `renderer.info.reset()`, `post.render()` and the stats.
   - It never mutates `sim` or `world`. It throws only on programming errors; the flow catches them and switches to view2d.
7. `pick(x, y)`:
   - projects the drawn ents except the player; the nearest one within `max(16, projected radius + 6)` px wins;
   - then pods within 12 px;
   - then bodies (`planets.bodies()` plus the star) by projected disc;
   - otherwise null. It uses screen projection only (no raycast), so stand-ins and dots pick the same way.
8. `project(x, y)`:
   - maps sim (x, y) to CSS px with the current origin and camera (`near.camera`);
   - `visible = clip.w > 0`;
   - for points behind the camera, `x, y` are mirrored and clamped to the canvas edge;
   - `dir*` points from the centre toward the point;
   - `scale` is the projected size of 1 sim unit at that depth.
   - `projectEnt` uses `ships.entPos`.
9. Context loss:
   - `webglcontextlost` → `preventDefault()`, `lost = true`, cancel hyper (its Promise resolves), `onContextLost()`;
   - `webglcontextrestored` → `post.restore()` and `restore()` on all parts (rebake sky and cube, set `needsUpdate` on materials, re-upload canvases), `lost = false`, `onContextRestored()`.
   - Callback errors are caught.
10. `dispose()` is idempotent:
    - removes the canvas and pointer listeners and detaches the cameras;
    - disposes the parts (each one disposes its `own`ed objects), post, the PMREM generator and the cube targets;
    - `renderer.dispose()`, `renderer.forceContextLoss()`, `canvas.remove()`, `ST.models.release()`.
    - After dispose every method is a no-op, and Promise-returning methods resolve at once.
11. `stats().fps` is an exponential average of `1/dt` (α = 0.1). `calls` and `triangles` come from `renderer.info.render` after both scene passes. Post passes are excluded by subtracting the post pass counter.
12. Budgets per tier are those of K.0-11. Planned load at high with 12 ships on screen: about 175 calls and about 350 000 triangles.

Uses: `ST.sim.player`, `ST.hulls.get`, `ST.models.acquire`, `ST.models.release`, `ST.models.preload`, `ST.models.stats`.

---

### ST.shipViewer (ship-viewer.js)

Purpose: the shipyard turntable. A small dedicated WebGL renderer shows one hull in a chosen livery under studio light, capped at 30 fps.

Decision: **a small renderer of its own, not the flight renderer.**
- The shipyard is open while docked, when the flight view is parked or disposed.
- The flight canvas has the wrong size and post chain for a 16:10 card.
- A view3d may not exist at all (2D mode).
- Two contexts at once stay well under the browser limit (Chrome: 16).
- The viewer frees its context at once with `forceContextLoss()` on dispose.

Public API:

```js
ST.shipViewer = { create(opts: ViewerOpts) → ShipViewer | null };
ViewerOpts = { parent: HTMLElement, settings: Settings, hull?: hullId, livery?: { a, b, glow },
               view?: 'hero'|'top'|'side', onLost?: () => void };
ShipViewer = { canvas /* addition */, set(spec: { hull?, livery?, view?, autoRotate? }) → void,
               resize(w, h, dpr) → void, dispose() → void };
```

Rules:
1. `create` returns null in the same cases as view3d rule 1: no three, a throwing constructor, or software GL under `'auto'`. It creates a canvas with `className = 'stt-ship-viewer'`.
2. Renderer: `antialias: true`, `alpha: true` (transparent clear, so the room art shows through), `powerPreference: 'low-power'`, dpr `min(devicePixelRatio, 1.5)`, Neutral tone mapping, sRGB, no shadows, no post.
3. Light:
   - key `DirectionalLight(#fff1e0, 2.6)` from (−0.6, 0.8, 0.5);
   - rim `DirectionalLight(#9fc4ff, 1.8)` from (0.7, 0.3, −0.8);
   - `HemisphereLight(#cfd8ff, #2a2018, 0.6)`;
   - env = `PMREMGenerator.fromScene(studio, 0.04)`. `studio` is a procedural inverted box (radius 10, #1a1c22) with 3 emissive softbox planes (#ffffff ×4, #ffe6c8 ×2, #c8dcff ×2). It is built once and disposed with the viewer, and replaces the missing RoomEnvironment.
4. Model: `ST.models.instance(hull, livery)`. When `onChange('ship:<hull>')` fires, the instance is rebuilt.
5. Framing: bounding radius `R = 0.55·length·scale`. The camera has fov 30 and sits at distance `R / sin(15°)·1.05`.
   - Views: hero (yaw −35°, pitch 22°), top (pitch 89.5°, nose toward the top of the screen), side (pitch 0, yaw 90°, nose to the right).
   - Auto-rotation only in hero, at 0.35 rad/s.
   - Drag: yaw 0.008 rad/px, pitch clamped to [−10°, 60°]. Auto-rotation resumes 2 s after release.
   - reducedMotion: no auto-rotation.
6. Loop: an rAF loop that draws only when at least 33 ms have passed since the last draw (30 fps cap). It skips drawing when `document.hidden`, when the canvas is not connected, or when the canvas size is 0. When nothing changes (no rotation, no drag, no pending model), it draws on demand only.
7. Context loss: `preventDefault`, stop drawing, `onLost()`. On restore: rebuild the env and redraw.
8. `dispose()` is idempotent:
   - cancels the rAF, removes the listeners, disposes the instance, env target, studio scene and renderer;
   - `forceContextLoss()`, `canvas.remove()`, `ST.models.release()`.

Uses: `ST.models.acquire`, `ST.models.release`, `ST.models.instance`, `ST.models.onChange`, `ST.models.shipInfo`, `ST.hulls.get`.

---

### Texts

WP-K draws no DOM text. It supplies about 10 keys for messages that F (settings, flow) and J (HUD) show. The keys live in `assets/startrader/i18n/en/k.json`; WP-K writes them and F and J display them.

| key | example |
| --- | --- |
| `startrader.view3d.fallback.software` | "No hardware 3D found: tactical view." |
| `startrader.view3d.fallback.lost` | "3D context lost: switched to tactical view." |
| `startrader.view3d.fallback.error` | "3D view failed: switched to tactical view." |
| `startrader.view3d.restored` | "3D view restored." |
| `startrader.view3d.tier.auto` / `.low` / `.medium` / `.high` / `.ultra` | "Auto", "Low", … |
| `startrader.view3d.tierChanged` | "Graphics quality: {tier}" |

### Tests

`scripts/test-startrader-view3d.mjs` runs static checks plus a vm load without three. Each check prints `PASS <name>`.

1. `files-exist`: the 12 WP-K files of K.0-13 exist (9 from 0.4 plus `view3d-fx-shaders.js`, `view3d-fx-particles.js` and `view3d-cameras.js`).
2. `syntax`: each file compiles with `new vm.Script(src, { filename })`.
3. `line-limit`: each file has fewer than 1 000 lines, and `view3d-fx-shaders.js` has fewer than 450.
4. `header-iife`: the first line matches `/^\/\* StarTrader [\w-]+: /` and the file contains the 0.1 IIFE wrapper.
5. `fetch-only-models`: `fetch(` appears only in `models.js`.
6. `forbidden-strings`: none of `http://`, `https://`, `.innerHTML`, `eval(`, `new Function`, `import(`, line-start `import `/`export `, or `document.write` appears.
7. `three-source`: no `window.THREE` and no `THREE.` identifier. `AuraDriftThree` appears in exactly one accessor in every file except `view3d-fx-shaders.js`, where it appears zero times.
8. `missing-addons`: none of `OrbitControls`, `DRACOLoader`, `MeshoptDecoder`, `RoomEnvironment`, `KTX2Loader`, `setDRACOLoader` or `setMeshoptDecoder` appears.
9. `no-shadows`: no `shadowMap.enabled = true` and no `castShadow = true`.
10. `class-prefix`: every string assigned to `className` starts with `stt-`.
11. `material-names`: `models.js` contains all eight `st_*` names and `/3d/startrader/v1/`, `manifest.json`, `versionedURL`, `BUILD_VERSION`, `20000`.
12. `software-probe`: `view3d.js` and `ship-viewer.js` contain `/swiftshader|llvmpipe|software/` and `WEBGL_debug_renderer_info`.
13. `context-loss`: `view3d.js` and `ship-viewer.js` contain `webglcontextlost`, `webglcontextrestored`, `preventDefault` and `forceContextLoss`.
14. `exports-load`: `loadCore()` plus the WP-K files in K.0-13 order load in a vm sandbox with a minimal `window` (no `AuraDriftThree`, no `document`) without throwing. `ST.models` has `manifest, load, ship, prop, standIn, acquire, release, stats, shipInfo, preload, instance, propInstance, onChange`. `ST.view3dParts` has `sky, planets, ships, particles, fx, post, hyper, cameras`, each with `create`, plus `fxShaders`.
15. `fx-shaders-shape`: `fxShaders.NOISE` is a non-empty string. `axial, flipbook, shell, ring, points` each have `vertex` and `fragment` strings that contain `void main`, contain neither `#version` nor `#include`, and name their K-contract attributes (`iPos`, `iDir`, `iFrame`, `uHitDir`, `iRad`, `aFrame`). `fallbackParticles()` and `fallbackFlipbook('fx-explosion-a', {a:'#000000',b:'#000000',c:'#ffffff',sky:'#000000'})` return null without `document`.
16. `null-without-three`: `ST.view3d.create({})`, `ST.shipViewer.create({})`, `ST.models.standIn('sparrow')` and `ST.models.instance('sparrow')` all return null, and `ST.models.stats().refs === 0`.
17. `ship-info-derived`: with no manifest, `ST.models.shipInfo('bastion').length === 120`, `shipInfo('sparrow').engines.length === 1` and `shipInfo('leviathan').engines.length === 3`.
18. `quality-table`: `QUALITY` has low, medium, high and ultra, each with every key of K.0-11. `dpr`, `calls`, `triangles`, `particles` and `bolts` never decrease from one tier to the next.
19. `math-mapping`: `toScene(10, 20, 0, 0)` deep-equals `[10, 0, -20]`; `rotY(0) === Math.PI/2`; `hullScale(9, 12) === 1.5`; `interp(0, 60, 0) === -1`; `chase(9, 0, false).dist === 99`.
20. `timers-paired`: every file that uses `requestAnimationFrame` or `setTimeout` also contains `cancelAnimationFrame` or `clearTimeout`.

### Risks

- Two-layer depth: a station prop crossing the 11 000-unit far/near swap can pop for one frame. The 500-unit hysteresis and doing the swap during cinematic cuts reduce this.
- Painting 2048 px planet textures on the CPU can cause hitches of 100 ms or more. Mitigation: one body per frame, nearest first, half size for minor bodies, and generation also during the hyper tunnel (`mid`).
- A tier change recompiles programs (light count, env). The warm-up render before `commitSize` keeps the old picture on screen, and the governor cooldown limits how often it happens.
- Old mobile GPUs may lack half-float render targets or `EXT_color_buffer_float`. Then the post constructor fails, post is disabled, and the direct low-tier path is used.
- If the flow stops calling `render` during `hyper`, the Promise waits. The flow contract (Requests, F) requires rendering to continue; `dispose` and context loss resolve the Promise.
- Until the real GLBs exist, everything runs on stand-ins, and the silent fallbacks can hide missing files. The browser smoke test must therefore assert on `ST.models.stats().failed` and `standIns`.

### API additions

- `ST.view3d.QUALITY`: shared tier table for the governor, the tests and the settings UI.
- `ST.view3d.supported()`: lets the settings screen grey out 3D without creating a renderer.
- `ST.view3d.math.{toScene, rotY, hullScale, chase, interp}`: pure mapping helpers, testable in Node, shareable with view2d and the HUD.
- `View.project(x, y)`: screen coordinates for HUD markers (the task asks for this).
- `View.projectEnt(id)`: HUD brackets follow the interpolated mesh instead of the raw sim position, so they do not jitter.
- `View.setOptions({ grain, reducedMotion })`: settings change without recreating the view.
- `ST.models.shipInfo(hullId)`: hardpoints, engines and lengths without three (also usable by G's outfitter blueprint).
- `ST.models.preload(ids)`: warm-up on `setSystem` and in the shipyard.
- `ST.models.instance(hullId, livery)`: livery-tinted clone shared by view3d-ships and ship-viewer.
- `ST.models.propInstance(id, node)`: station, gate and pod clones.
- `ST.models.onChange(fn)`: replaces stand-ins with real templates.
- `ST.models.ROOT`: single source of the pack path.
- `ShipViewer.canvas`: the screen may need the element for layout.
- `ST.view3dParts.{sky, planets, ships, particles, fx, post, hyper, cameras}.create(K)`: WP-K internal namespace.
- `ST.view3dParts.fxShaders` (`NOISE, axial, flipbook, shell, ring, points, fallbackParticles, fallbackFlipbook`): GLSL and generated fallbacks moved out of fx and particles to keep both under the line limit.
- `SkyPart.flashLights()`: sky owns the fixed flash lights and lends them to fx, so the light count never changes.
- New files, in K.0-13 order: `view3d-fx-shaders.js` (43a, after `view3d-ships.js`), `view3d-fx-particles.js` (43b, before `view3d-fx.js`) and `view3d-cameras.js` (46a, after `view3d-hyper.js`, before `view3d.js`). They keep every file under 1 000 lines. The coordinator edits the loader list and the 0.4 module table.

### Requests to other work packages

- **E**: `SimBody.kind` uses the `Body.kind` values plus `'star'` and `'gate'`, and `SimBody.id` equals `Body.id`. Needed to find seed, rings and kind.
- **E**: `Ent.thr` (0..1, the forward thrust applied in the last step) and `Ent.boost` (afterburner). Needed for engine plumes.
- **E**: beam shots carry `len`, the beam length after hit clipping. Shot `kind` is one of `'bolt'|'beam'|'missile'|'mine'`.
- **E**: SimEvent fields:
  - `hit { target, x, y, dmg, shield: boolean }`;
  - `shield { target, x, y, dmg }`;
  - `explode { id, x, y, hull, role }`;
  - `jumpin`/`jumpout { id, x, y, heading }`;
  - `launch`/`dock { id, body }`;
  - `scoop { pod, x, y }`.
  - Each `ST.sim.step` call advances exactly 1/60 s (time warp = more calls).
- **I**: `ST.planetArt.texture(body, size)` is synchronous, deterministic and cached. It returns `{ map: canvas (size × size/2, sRGB), emissive: canvas | null, clouds: canvas | null, key }`.
- **I**: `ST.art.sheet(id)` returns `{ id, w, h, cols, rows, cw, ch, frames, img: HTMLImageElement | null, ready }` or null. A call starts the lazy load, and `onChange` fires when an image arrives.
- **I** (and coordinator): confirm the frame order of `fx-particles` (0 spark, 1 glow, 2 smoke a, 3 smoke b, 4 shield ripple, 5 impact star, 6 warp flash, 7 streak, 8 ring) and of `fx-debris` (0–8 fragments). `fxShaders.fallbackParticles` follows the same order.
- **J**: `ST.view2d` implements the same View members, including `project`, `projectEnt`, `setOptions` and the `pick` return shape `{ kind, id } | null`, so the flow and the HUD need no branches.
- **J**: stylesheet rules `.stt-app .stt-view-canvas { position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:none }` and `.stt-app .stt-ship-viewer { width:100%; height:100%; display:block }`.
- **J**: the HUD draws all target and nav markers from `projectEnt`/`project`.
- **F**: the flow calls `view.render(frame)` on every rAF while flight, hyper or a cinematic shot runs. This includes `hyper`, and pause (at about 10 fps with `paused: true`). It passes the drained `SimEvent[]` and the `alpha` from its step accumulator, and calls `resize(w, h, dpr)` from its ResizeObserver.
- **F**: on `onContextLost` or a throwing `render`, the flow switches to view2d. It parks the 3D view (context lost) or disposes it (error). It calls `setSystem` inside `hyper({ mid })` and calls `dispose` on teardown.
- **G**: the shipyard creates `ST.shipViewer` when shown and disposes it on hide or tab change. When `create` returns null or `onLost` fires, it shows `ST.shipArt` hero sprites instead.
- **Coordinator (0.4, 0.9)**:
  - loader list and module table get the three new files at positions 43a, 43b and 46a (K.0-13);
  - manifest `props` ids `station-ring`, `station-base`, `gate`, `pod` and `asteroids` (nodes `rock_0..3`, at most 120 triangles each);
  - every ship entry has `engines` and `lights` with unique node names;
  - glow materials carry KHR_materials_emissive_strength or rely on the runtime defaults of models rule 8.

### Review notes

- Finding 1 (minor, view3d-fx.js at the line limit): resolved. Added `view3d-fx-shaders.js` (`ST.view3dParts.fxShaders`) for all fx and particle GLSL (axial bolt/beam, flipbook, shell, ring, points) and the generated fallback particle atlas and flipbooks, with a fixed attribute and uniform contract. It loads at 43a, before `view3d-fx-particles.js` (43b) and `view3d-fx.js`. Added K.0-13, a file, order and line-estimate table (fx 680, fx-shaders 420), and updated the tests: `files-exist` now expects 12 files, `line-limit` has a 450-line cap for fx-shaders, `three-source` has the zero-accessor exception, `exports-load` includes fxShaders, and the new check `fx-shaders-shape`. The API additions list the module and `SkyPart.flashLights()`, which was already used by fx but missing from the sky API.

## Part L+M — Audio, Strudel route, registration, harness, i18n tooling, guards and docs (WP-L, WP-M)

Code facts this part relies on. Each was checked in the worktree:

- **Synth Studio route.** `internal/server/synth_studio_strudel.go:8-43` serves it. It needs `desktopScopeRead` and `VirtualDesktop.Enabled`, allows only GET and HEAD, and sets CSP, XFO, no-store, Referrer-Policy and Permissions-Policy. It is registered at `internal/server/server_routes.go:675`.
- **Synth Studio player.** It uses `initStrudel` → `registerSound` → the `audioWorklet.addModule` data-URL-to-blob wrap → `initAudio`. It drops messages while an evaluation is pending.
- **Master gain hook in the bundle.** `strudel.js` exports `getSuperdoughAudioController` (export map, line 122). `gr()` creates a controller whose `output` builds `ChannelMerger → destinationGain (GainNode) → ctx.destination`. Every voice reaches the merger through `connectToDestination`. `output.reset()` rebuilds `destinationGain`.
- **Soft stop.** `initStrudel` returns a repl with `start/stop/pause/setCps`, so `repl.stop()` is a soft stop.
- **Translation loading.** `internal/i18n/i18n.go:59-135` merges **every** `ui/lang/*/<code>.json` into the server store and builds sections by key prefix. `ui/i18n_conflicts_test.go` walks all of `ui/lang`: values must be flat strings, and a key defined in two folders must have the same value. `ui/i18n_audit_regression_test.go` forbids line breaks that the English value does not have.
- **Static `/lang/` path.** Runenpfad fetches `/lang/runenpfad/<code>.json` (`runenpfad/app.js:926`). `assets/web-assets.json` ships `ui/lang`, `ui/3d` and `ui/img`, but not `ui/testdata`.
- **App materials test.** `ui/desktop_app_materials_test.go:648-705` parses every stylesheet of `DESKTOP_APP_ASSETS`. A sheet it cannot read is an error (line 691). An exempt entry that no app loads is also an error (line 705). The loader entry and the exemptions therefore have to land together, after all four sheets exist.
- **Loader block position.** `'aura-drift': {` opens at `ui/js/desktop/core/module-loader.js:149`. Its block closes before `infra:`.
- **Manual chapter count.** `TestManualHubChapterCountMatchesTheFiles` (`internal/audit/desktop_features_docs_test.go:17`) compares the en chapter files with the text "same N chapters" in `documentation/manuals/README.md`, which currently says 35. Chapters run 01-34 plus 36, so StarTrader gets chapter **37**.
- **New AGENTS.md files are git-ignored.** `.gitignore:143-144` has `AGENTS.md` and `!/AGENTS.md`.

### Module manifest (assets/startrader/modules.json) — single source of the load order

**Purpose:** one tracked, machine-readable list of every game module. The loader block, the Go guard, the test kit and the dev harness all check against it, so every later split is one coordinated edit.

**Public API**
```json
{ "version": 1,
  "vendor": ["/js/vendor/aura-drift/three-runtime.js"],
  "base": "/js/desktop/apps/startrader/",
  "modules": [ { "file": "core.js", "wp": "A", "kind": "core" } ],
  "frameOnly": ["strudel-player.js"] }
```

**Rules**
1. `modules` holds exactly these 69 rows, in this order. Rows 1–30 and 37 are `core`; all others are `dom`. This list replaces the table of Part 0.4. It adds the splits that Parts D, E, F, K and L announced: rows 21, 26, 35, 47, 51, 56 and 67.

| # | file | WP | # | file | WP | # | file | WP |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | core.js | A | 24 | sim-weapons.js | E | 47 | view3d-fx-particles.js | K |
| 2 | rng.js | A | 25 | sim-ai.js | E | 48 | view3d-fx.js | K |
| 3 | names.js | A | 26 | sim-ai-roles.js | E | 49 | view3d-post.js | K |
| 4 | data-goods.js | A | 27 | sim-traffic.js | E | 50 | view3d-hyper.js | K |
| 5 | data-hulls.js | A | 28 | sim-hails.js | E | 51 | view3d-cameras.js | K |
| 6 | data-equipment.js | A | 29 | world.js | C | 52 | view3d.js | K |
| 7 | data-species.js | A | 30 | save.js | C | 53 | ship-viewer.js | K |
| 8 | galaxy.js | B | 31 | art.js | I | 54 | map-view.js | H |
| 9 | galaxy-routes.js | B | 32 | portraits.js | I | 55 | screens-title.js | F |
| 10 | factions.js | B | 33 | planet-art.js | I | 56 | screens-menus.js | F |
| 11 | diplomacy.js | B | 34 | ship-art.js | I | 57 | screens-hub.js | F |
| 12 | ships.js | C | 35 | sfx-recipes.js | L | 58 | screens-market.js | F |
| 13 | economy.js | C | 36 | sfx.js | L | 59 | screens-shipyard.js | G |
| 14 | events.js | C | 37 | music-tracks.js | L | 60 | screens-outfitter.js | G |
| 15 | npc.js | C | 38 | music.js | L | 61 | screens-cantina.js | G |
| 16 | player.js | C | 39 | ui-kit.js | F | 62 | screens-admin.js | G |
| 17 | law.js | D | 40 | input.js | J | 63 | screens-map.js | H |
| 18 | missions-data.js | D | 41 | hud.js | J | 64 | screens-status.js | G |
| 19 | missions.js | D | 42 | view2d.js | J | 65 | screens-comm.js | G |
| 20 | dialogue-data.js | D | 43 | models.js | K | 66 | screens-end.js | G |
| 21 | dialogue-data-port.js | D | 44 | view3d-sky.js | K | 67 | flow-space.js | F |
| 22 | dialogue.js | D | 45 | view3d-planets.js | K | 68 | flow.js | F |
| 23 | sim.js | E | 46 | view3d-ships.js | K | 69 | app.js | F |

2. Only the coordinator edits this file. When a WP reports a new `<module>-<topic>.js`, the coordinator makes one edit set in one commit: insert the row directly after its parent module (or at the position the part names), update Part 0.4, and update the module-loader block if registration has already landed.
3. `file` values are unique and match `/^[a-z0-9-]+\.js$/`. `kind` is `core` or `dom`, and `wp` is `A`…`L`. Output is `JSON.stringify(obj, null, 2) + '\n'` with LF line endings.
4. Consumers:
   - The WP-A kit derives `ALL_MODULES` (every `file` without `.js`, in order) and `CORE_MODULES` / `DOM_MODULES` (by `kind`) from this file.
   - The Go guard compares this file with the loader block.
   - The dev harness loads modules in this order.

**Uses:** none.

### ST.sfxRecipes (ui/js/desktop/apps/startrader/sfx-recipes.js)

**Purpose:** the node-graph recipe for every effect, kept apart from `sfx.js` so that both files stay well below 1 000 lines. It holds data and builder functions only and creates no audio context.

**Public API**
```js
ST.sfxRecipes = {
  RECIPES                     // frozen { [name]: Recipe }, exactly the 42 rows of the table below
};
// Recipe = { bus: 'weapons'|'impacts'|'engine'|'ui'|'alerts', dur: seconds (Infinity for loops), loop: boolean,
//            build(v) → void,                // schedules every node of one voice through the VoiceKit v
//            update?(v, p) → void }          // loops only; p = { throttle 0..1, boost 0|1 }
// VoiceKit (made by ST.sfx per voice) = { ctx, t0, dur, pitch, out /* GainNode into the voice panner */,
//   osc(type, freq) → OscillatorNode,          // freq × pitch applied by the kit
//   noise() → AudioBufferSourceNode,           // shared looped 2 s buffer, playbackRate = pitch
//   filter(type, freq, q = 0.7) → BiquadFilterNode, gain(v = 1) → GainNode, shaper() → WaveShaperNode (shared tanh curve),
//   env(gainNode, peak, attack, decay, at = 0), sweep(param, from, to, time, at = 0, curve = 'exp'|'lin'),
//   start(sourceNode, at = 0, stopAt = dur) }  // the first started source is the voice anchor
```

**Rules**
1. Loading the file touches no `window`, `document` or `AudioContext`. `build` creates nodes only through `v`, so that `ST.sfx` can disconnect all of them. No recipe calls `Math.random` (noise comes from the shared buffer).
2. Frequencies are in Hz and times in seconds. "noise BP f Qq" means looped noise into a bandpass filter. Every envelope uses `v.env`, which starts at 0.0001, ramps exponentially to the peak in the attack time and decays exponentially to 0.0001.

| name | bus | dur | recipe |
| --- | --- | --- | --- |
| laser_pulse | weapons | 0.15 | square 1400→420 exp in 0.12 + sine 2800→900 at 0.4; LP 5000; attack 0.002, decay to 0.14 |
| laser_beam | weapons | 0.35 | saw 220 + saw 223; BP 1800 Q4 whose freq is swept by an 18 Hz sine LFO ±400; attack 0.015, hold to 0.25, release 0.1 |
| plasma | weapons | 0.30 | sine 180→60 in 0.25 → WaveShaper + noise BP 900 Q1 decaying in 0.2 at 0.5 |
| railgun | weapons | 0.25 | noise HP 2000 for 0.05 + sine 90 thump (decay 0.18) + saw 3000→200 zip in 0.09 at 0.3 |
| ion | weapons | 0.24 | square 600 FM-modulated by a 37 Hz sine (depth 300) → BP 1200 Q6, decay 0.22 |
| flak | weapons | 0.15 | noise LP 1200 decaying in 0.1 + triangle 140→70 in 0.12 |
| point_defence | weapons | 0.10 | the laser_pulse build at pitch × 1.6, peak × 0.5 |
| missile_launch | weapons | 0.75 | noise BP swept 400→2500 in 0.6 (attack 0.03, decay 0.7) + sine 70 thump for 0.1 |
| mine_drop | weapons | 0.12 | triangle 300→150 in 0.08 + noise HP 3000 click of 0.01 |
| explosion_small | impacts | 0.70 | noise LP 2400→300 in 0.5 (attack 0.003, decay 0.6) + sine 110→40 in 0.3 |
| explosion_large | impacts | 2.00 | noise LP 1200→150 in 1.6 (decay 1.8) + noise HP 3500 "crackle" amplitude-modulated by a 12 Hz square for 0.8 + sine 60→28 sub (decay 1.0) → WaveShaper |
| shield_hit | impacts | 0.30 | sine 900 + sine 1350 ring-modulated by a 63 Hz sine → BP 1100 Q3, decay 0.25 + noise HP 4000 for 0.04 |
| hull_hit | impacts | 0.40 | noise BP 700 Q1.2 decaying in 0.12 + square 85 for 0.08 + sines 523/1187/1739 at 0.08 each decaying in 0.35 |
| pod_scoop | impacts | 0.22 | sine 500→1000 in 0.12, then triangle 1500 for 0.06 starting at 0.08 |
| engine (loop) | engine | ∞ | saw 46 + saw 46.7 → LP (300 + 900·throttle) Q2 + noise BP 180 Q0.7 at 0.3·throttle; rate = 1 + 0.4·throttle; boost adds noise HP 900 at 0.25 |
| cruise_engage | impacts | 1.10 | saw 80→320 in 0.8 → LP 400→3000 + noise BP swept 600→3000 in 1.0 |
| cruise_disengage | impacts | 0.70 | saw 320→80 in 0.6 → LP 3000→400 |
| jump_charge (loop) | alerts | ∞ | sine 110→880 exp in 3.0 + square 55→440 at 0.15 → LP following 4×freq; tremolo rate 6→24 in 3.0; holds at the top after 3 s |
| jump | alerts | 1.60 | noise LP 8000→200 in 1.4 + sine 880→40 in 1.2 + reversed swell (gain ramps up 0.3 s, then cut) |
| jump_in | alerts | 0.70 | sine 40→400 in 0.5 + noise burst LP 3000 for 0.15 |
| dock_clamp | impacts | 0.80 | two clanks at t = 0 and 0.18 (each noise BP 1600 Q8 decaying in 0.09 + square 120 for 0.05) + hiss noise HP 3000 from 0.25 to 0.75 |
| launch | impacts | 1.00 | hiss noise HP 2000 for 0.3 + saw 60→160 in 0.9 → LP 600 |
| afterburner | engine | 0.50 | noise BP 300→900 in 0.5 |
| alarm (loop) | alerts | ∞ | square alternating 880/660 every 0.25 → LP 3000, gain 0.25 |
| alarm_once | alerts | 0.50 | two alarm cycles |
| siren | alerts | 1.20 | sine swept 700↔1000 by a 2 Hz triangle LFO |
| missile_lock | alerts | 0.30 | square 1200, 0.05 on / 0.05 off, ×3 |
| hail_chime | alerts | 0.55 | sines 1046.5 (0–0.12), 1318.5 (0.12–0.24), 1568 (0.24–0.5); attack 0.005 each |
| scan_sweep | ui | 1.00 | sine 400→2400 in 0.9 → LP 4000 + triangle 3000 ticks of 0.01 every 0.15 |
| scan (loop) | ui | ∞ | sine 1200, amplitude-modulated by a 3 Hz sine, gain 0.08 |
| beam (loop) | weapons | ∞ | the laser_beam timbre held while firing |
| message | ui | 0.14 | sine 1500 for 0.06, then sine 2000 for 0.06 |
| buy | ui | 0.18 | sine 660→990 in 0.08 + triangle 1320 for 0.08 starting at 0.05 |
| sell | ui | 0.20 | triangle 990 for 0.07, then 1480 for 0.07 + noise HP 5000 tick |
| error | ui | 0.25 | square 220 for 0.1, then 165 for 0.1 → LP 1500 |
| click | ui | 0.03 | noise HP 3000 decaying in 0.012 + sine 1800 for 0.01 |
| hover | ui | 0.03 | sine 2400 for 0.02 at gain 0.15 |
| tab | ui | 0.06 | triangle 1200→1500 in 0.05 |
| level_up | ui | 0.80 | triangle C5 E5 G5 C6 (523/659/784/1046), 0.09 each, spaced 0.07; last note 0.4 with a 0.25 s delay echo |
| mission_accept | ui | 0.22 | sine 784 for 0.1, then 1175 for 0.1 |
| mission_complete | ui | 0.70 | square → LP 2500 arpeggio 523/659/784/1046 spaced 0.1 + sine 2093 shimmer decaying in 0.4 |
| mission_fail | ui | 0.50 | triangle 392 → 311 → 262, 0.15 each |

3. The five rows marked (loop) have `loop: true` and `dur: Infinity`, and they define `update`. Every other row (37) is a one-shot with `dur ≤ 3.2`. `laser_beam` stays a one-shot.

**Uses:** none (the VoiceKit comes from ST.sfx, which is in the same WP).

### ST.sfx (ui/js/desktop/apps/startrader/sfx.js)

**Purpose:** in-page WebAudio playback of every game effect: buses, polyphony, loops and settings. It also owns the pure mapping from SimEvent to effect.

**Public API**
```js
ST.sfx = {
  NAMES,                      // frozen string[37]: the one-shot names of ST.sfxRecipes.RECIPES, in table order
  LOOPS,                      // frozen ['engine','jump_charge','alarm','scan','beam']
  create(settings),           // settings: { sfx: 0..1, muted: boolean } → Sfx
  eventSound(ev, view)        // pure: SimEvent, view { playerId, x, y } → SoundCue | null
};
// Sfx = {
//   unlock() → Promise<boolean>         creates/resumes the AudioContext; call from a user gesture; idempotent
//   play(name, opts?) → voiceId (int > 0) | 0 (dropped, unknown, locked, muted, rate-limited)
//        opts: { gain = 1 (0..2), pitch = 1 (0.25..4 rate multiplier), pan = 0 (-1..1), when = 0 (s delay) }
//   loop(name, opts?) → LoopHandle | null   (null before unlock or for a non-loop name)
//        LoopHandle = { set({ gain, pitch, pan, throttle, boost }), stop(fadeSec = 0.15) }
//   setVolume(v 0..1), setMuted(bool), suspend(), resume(), dispose()
//   stats() → { state, voices, dropped, loops }           // API addition
// }
// SoundCue = { name, opts: { gain, pitch, pan }, loop?: true, stop?: true }
```

**Rules**
1. Loading the file creates no AudioContext and touches no `window` API. `create()` only stores the settings. `unlock()` creates the context with `new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' })` and then calls `resume()`. Before unlock, `play` returns 0 and `loop` returns null, and neither throws.
2. **Bus graph:**
   - `voice (recipe nodes → v.out → StereoPanner) → bus → master → limiter → destination`.
   - Bus gains: `weapons` 0.8, `impacts` 1.0, `engine` 0.55, `ui` 0.6, `alerts` 0.7.
   - `master.gain` = `muted ? 0 : sfx² × 0.9`, set with `setTargetAtTime(v, now, 0.03)`.
   - The limiter is a `DynamicsCompressor` with threshold −6 dB, knee 0, ratio 20, attack 0.002 s and release 0.12 s.
3. **Shared nodes.** One 2 s mono white-noise buffer is made per context with `Math.random` (presentation only) and looped by every noise source. One 256-sample `tanh(3x)` WaveShaper curve is shared. Both are handed to the recipes through the VoiceKit.
4. **Polyphony.**
   - `MAX_VOICES = 24` one-shots. Loops do not count.
   - Per-name caps: `laser_pulse`, `flak` and `point_defence` 6; `explosion_small` and `explosion_large` 5; `shield_hit` and `hull_hit` 6; every other name 3.
   - Priorities by bus: alerts 3, impacts 2, weapons 1, engine 1, ui 1.
   - At the per-name cap, the oldest voice of that name is stolen. At the total cap, the oldest voice whose priority is ≤ the new voice's priority is stolen. If none exists, the new voice is dropped and `dropped++`.
   - A stolen voice fades over 15 ms and then stops. A voice is freed when its anchor source fires `onended`, which disconnects all of its nodes.
5. **Rate limit.** The same name is not started more than once per 30 ms. Repeats inside that window return 0.
6. Every voice stops at `t0 + when + dur + 0.05`. Pan uses the voice's `StereoPannerNode`. Pitch multiplies every oscillator frequency and the `playbackRate` of noise sources.
7. **Loops.** `loop(name)` builds the recipe once and calls `update` on every `set`, with parameter changes applied by `setTargetAtTime(·, now, 0.05)`. `stop(f)` ramps the loop gain to 0.0001 over `f` seconds and then stops it. At most one handle exists per loop name; a second `loop(name)` returns the existing handle.
8. **Inactivity.** `suspend()` calls `ctx.suspend()` while the context is running. `resume()` calls `ctx.resume()` while it is suspended. Flow calls `suspend()` whenever `!ctx.isActive() || document.hidden`, and `resume()` on return.
9. `dispose()` stops all voices and loops, calls `ctx.close()`, is idempotent, and makes every later call a no-op.
10. **`eventSound(ev, view)` mapping.** The event involves the player (`mine`) when `view.playerId` is among the event's `owner`, `id`, `target` or `by`.
    - **Attenuation for events that do not involve the player:**
      - `dist = hypot(ev.x − view.x, ev.y − view.y)` and `g = max(0, 1 − dist/2400)^1.6`.
      - If `g < 0.03` the result is null.
      - `pan = clamp((ev.x − view.x)/900, −1, 1)`.
    - Events that involve the player have pan 0 and g 1. Events without `x`/`y` that do not involve the player give null.

    | SimEvent `type` | effect |
    | --- | --- |
    | fire | Chosen by `ev.item`: pulse_laser→laser_pulse, beam_laser→laser_beam, plasma_cannon→plasma, railgun→railgun, ion_disruptor→ion, flak_cannon→flak, seeker_missile→missile_launch, torpedo→missile_launch (pitch 0.7), emp_missile→missile_launch (pitch 1.2), mine→mine_drop, gun_turret→laser_pulse (pitch 0.8), point_defence→point_defence. Unknown items fall back to `ST.equipment.get(item).weapon.kind` (bolt→laser_pulse, beam→laser_beam, missile→missile_launch, mine→mine_drop). The player's own fire uses gain 0.7. |
    | hit | hull_hit |
    | shield | shield_hit |
    | explode | explosion_large when `ST.hulls.get(ev.hull).size ≥ 3`, otherwise explosion_small |
    | jumpout | jump; for the player also `{ name: 'jump_charge', stop: true }` (flow stops that loop) |
    | jumpin | jump_in |
    | dock | dock_clamp (player only) |
    | launch | launch (player only) |
    | scoop | pod_scoop (player only) |
    | hail | hail_chime |
    | crime | siren (player is `by`) |
    | msg | message |
    | alarm | alarm_once |
    | charge | `{ name: 'jump_charge', loop: true }` (player only) |
    | cruise | cruise_engage when `ev.on`, otherwise cruise_disengage (player only) |
    | spawn, despawn, kill, pod | null |

    A `jumpout` returns a two-cue result as an array, and every other type returns one cue or null. Flow also stops the `jump_charge` loop whenever `sim.jump` is null.
11. **Settings.** Flow passes `settings.sfx` and `settings.muted` from `aurago.desktop.startrader.settings.v1` (0.11). `setVolume` and `setMuted` apply within 30 ms.

**Uses:** `ST.sfxRecipes.RECIPES` (same WP), `ST.util.clamp`, `ST.util.dist`, `ST.hulls.get`, `ST.equipment.get`.

### ST.musicTracks (ui/js/desktop/apps/startrader/music-tracks.js) — core

**Purpose:** deterministic Strudel pattern templates, one per situation, and the seeded musical parameters per galaxy and faction archetype. The module returns code strings only and never plays anything.

**Public API**
```js
ST.musicTracks = {
  SITUATIONS,                 // frozen ['title','port_core','port_frontier','port_pirate','cruise','tension','combat','hyper','win','loss']
  ARCHETYPES,                 // frozen table below, keyed by archetype id
  paramsFor(seed, g, archetype) → MusicParams,
  build(situation, params) → string,           // complete Strudel code; throws Error on unknown situation or bad params
  portSituation(dock) → 'port_core'|'port_frontier'|'port_pirate',     // API addition
  flightSituation(sim) → 'cruise'|'tension'|'combat'|'hyper'          // API addition
};
MusicParams = {
  archetype,                  // normalised: one of the ARCHETYPES keys
  root,                       // 'c'|'db'|'d'|'eb'|'e'|'f'|'gb'|'g'|'ab'|'a'|'bb'|'b'
  mode,                       // one of MODES
  cpm,                        // base cycles per minute = bpm/4, 2 decimals
  prog,                       // int[4], chord-root scale degrees 0..6, prog[0] = 0
  motif,                      // int[8], scale degree 0..7 or -1 (rest), motif[0] = 0, ≥ 5 notes
  arp,                        // int[8], degrees 0..9
  lead, pad,                  // timbres from TIMBRES
  lpfLo, lpfHi,               // ints in Hz, lpfLo < lpfHi
  room,                       // 0.10..0.85, 2 decimals
  master                      // 0..1, default 1; used only in gain fallback mode (see ST.music rule 9)
};
```

**Rules**
1. `MODES = ['major','minor','dorian','phrygian','lydian','mixolydian','harmonic:minor','major:pentatonic','minor:pentatonic','phrygian:dominant']`. `TIMBRES = ['sine','triangle','square','sawtooth','supersaw','pulse']`. `ROOTS` is the 12 roots above. Sharps are never emitted; roots use flats only.
2. **ARCHETYPES.** An unknown or empty archetype maps to `frontier`.

| id | bpm | mode | lead | pad | lpfLo | lpfHi | room |
| --- | --- | --- | --- | --- | --- | --- | --- |
| league | 112 | mixolydian | pulse | triangle | 800 | 3200 | .35 |
| empire | 96 | harmonic:minor | sawtooth | supersaw | 500 | 2200 | .55 |
| republic | 104 | major | triangle | supersaw | 900 | 3600 | .40 |
| technocracy | 120 | lydian | square | sine | 1000 | 4200 | .30 |
| theocracy | 84 | dorian | sine | supersaw | 400 | 1800 | .75 |
| syndicate | 116 | minor | sawtooth | pulse | 600 | 2400 | .30 |
| union | 100 | major:pentatonic | triangle | triangle | 700 | 3000 | .45 |
| nomads | 92 | phrygian:dominant | pulse | sine | 500 | 2000 | .60 |
| clans | 108 | minor:pentatonic | sawtooth | square | 600 | 2600 | .35 |
| pirate | 124 | phrygian | square | sawtooth | 400 | 1800 | .25 |
| frontier | 98 | dorian | triangle | sine | 600 | 2400 | .50 |

3. **paramsFor.** The random stream is `r = ST.rng.stream(seed, 'music', g, archetypeId)`.
   - `root = r.pick(ROOTS)`.
   - `cpm = round((bpm + r.irange(−6, 6)) / 4, 2)`.
   - `lpfLo` and `lpfHi` are each multiplied by `r.range(0.9, 1.1)` and rounded to 10. If `lpfLo ≥ lpfHi` afterwards, `lpfHi = lpfLo + 400`.
   - `room = clamp(room + r.range(−.05, .05), .1, .85)`, rounded to 2 digits.
   - `prog = r.pick(PROGS)` with `PROGS = [[0,5,3,4],[0,3,4,0],[0,6,5,4],[0,2,5,4],[0,4,5,3],[0,5,6,4]]`.
   - `arp = r.pick(ARPS)` with `ARPS = [[0,2,4,7,4,2,4,7],[0,4,2,4,7,4,2,4],[0,2,4,2,7,4,2,0],[0,4,7,9,7,4,2,4]]`.
   - **motif:** `m[0] = 0`. For i = 1..7: if `r.chance(.3)`, `m[i] = −1`; otherwise `m[i] = clamp(last + r.pick([−3,−2,−1,1,2,3]), 0, 7)`, where `last` is the previous non-rest value. Afterwards, if fewer than 5 notes remain, steps 2, 4 and 6 are set to `last` in order until 5 notes exist.
   - The result is a fresh plain object (JSON-safe) with `master: 1`. The same `(seed, g, archetype)` always gives a deep-equal result.
4. **Situation adjustments inside `build`.**
   - Mode override:
     - **win:** `'major'` unless the mode is already bright (major, lydian, mixolydian or major:pentatonic).
     - **loss:** `'minor'` unless the mode is already dark (minor, dorian, phrygian, harmonic:minor, minor:pentatonic or phrygian:dominant).
     - **port_pirate:** `'phrygian'`.
     - **tension:** `'dorian'` when the mode is bright.
   - Tempo factor: title .8, port_core .9, port_frontier .85, port_pirate .95, cruise .85, tension .9, combat 1.25, hyper 1.4, win .9, loss .6. Then `cpm = clamp(round(cpm × factor, 2), 14, 44)`.
5. **Substitution.** Templates are fixed strings containing `{{token}}` placeholders, replaced from sanitised values only:

| token | value |
| --- | --- |
| `{{cpm}}` | the number |
| `{{scale}}` / `{{scaleLow}}` / `{{scaleHigh}}` | `root + '3' / '2' / '4' + ':' + mode` |
| `{{prog}}` | `'<' + prog.map(d => '[' + d + ',' + (d + 2) + ',' + (d + 4) + ']').join(' ') + '>'` |
| `{{bass}}` | `'<' + prog.join(' ') + '>'` |
| `{{motif}}` | motif steps joined by spaces, with −1 written as `~` |
| `{{arp}}` | arp joined by spaces |
| `{{lead}}`, `{{pad}}` | timbre names |
| `{{lpfLo}}`, `{{lpfHi}}`, `{{room}}` | the numbers |
| `{{g:X}}` | `(X × clamp(master ?? 1, 0, 1)).toFixed(3)` |

   Before substitution every value is checked: root against ROOTS, mode against MODES, timbres against TIMBRES, numbers with `Number.isFinite`, and prog/motif/arp entries as integers in their ranges. A failed check, or any `{{` left in the output, throws. Output uses LF line endings and is at most 4 096 bytes.
6. **Dialect.** Templates call only `setcpm, stack, s, n, scale, struct, every, sometimesBy, fast, slow, gain, room, lpf, delay, delayfeedback, attack, decay, sustain, release, pan, orbit, unison, hpf` and use the `sine.range`, `perlin.range` and `x => x.…` forms. All of these appear in the eight Synth Studio demos, which `TestSynthStudioStrudelBrowser` runs verbatim against this bundle. Sound names are only `bd sd hh oh cp` (the player's drum voices) and the waveforms `sine triangle square sawtooth supersaw pulse`.
7. **Templates.** These are the exact texts. Line one is always `setcpm({{cpm}})`, followed by:
```text
title:
stack(
  n("{{prog}}").scale("{{scale}}").s("supersaw").unison(3).attack(1.5).decay(.8).sustain(.8).release(3)
    .lpf(sine.range({{lpfLo}}, {{lpfHi}}).slow(16)).room({{room}}).gain({{g:.26}}).orbit(1),
  n("{{arp}}").scale("{{scaleHigh}}").s("triangle").decay(.22).sustain(0).delay(.45).delayfeedback(.45)
    .pan(sine.range(.25, .75).slow(8)).gain({{g:.16}}).orbit(2),
  n("{{motif}}").slow(2).scale("{{scaleHigh}}").s("{{lead}}").attack(.06).release(1.2).lpf(2600).room({{room}}).gain({{g:.18}}).orbit(3),
  n("{{bass}}").scale("{{scaleLow}}").s("sine").attack(.02).decay(1.4).sustain(.5).gain({{g:.32}}).orbit(4),
  s("bd ~ ~ ~").gain({{g:.30}}).orbit(5)
)
cruise:
stack(
  s("bd ~ ~ bd ~ ~ bd ~").gain({{g:.40}}).orbit(1),
  s("~ hh ~ hh ~ hh ~ hh").hpf(6000).gain(perlin.range({{g:.08}}, {{g:.16}})).orbit(1),
  n("{{bass}}").struct("t ~ t ~ t ~ t t").scale("{{scaleLow}}").s("triangle").decay(.3).sustain(.2).lpf(900).gain({{g:.30}}).orbit(2),
  n("{{prog}}").scale("{{scale}}").s("{{pad}}").attack(.8).sustain(.7).release(2)
    .lpf(perlin.range({{lpfLo}}, {{lpfHi}}).slow(8)).room({{room}}).gain({{g:.18}}).orbit(3),
  n("{{motif}}").scale("{{scaleHigh}}").s("{{lead}}").decay(.25).sustain(.1).every(4, x => x.fast(2))
    .delay(.3).delayfeedback(.35).pan(sine.range(.3, .7).slow(6)).gain({{g:.14}}).orbit(4)
)
tension:
stack(
  n("{{bass}}").scale("{{scaleLow}}").s("sawtooth").attack(.5).sustain(1).release(1.5)
    .lpf(perlin.range(180, 520).slow(4)).gain({{g:.26}}).orbit(1),
  s("hh*16").hpf(7000).gain(perlin.range(0, {{g:.10}}).fast(2)).pan(perlin.range(.2, .8)).orbit(2),
  s("bd ~ ~ ~ ~ ~ bd ~").gain({{g:.34}}).orbit(2),
  n("{{motif}}").slow(2).scale("{{scale}}").s("{{lead}}").attack(.2).release(1).sometimesBy(.4, x => x.fast(2))
    .lpf({{lpfLo}}).room({{room}}).gain({{g:.14}}).orbit(3),
  n("[0,1]").slow(2).scale("{{scaleHigh}}").s("sine").attack(2).sustain(1).release(2).gain({{g:.08}}).orbit(4)
)
combat:
stack(
  s("bd*4").gain({{g:.48}}).orbit(1),
  s("~ sd ~ sd").room(.2).gain({{g:.38}}).orbit(1),
  s("hh*16").hpf(7500).gain({{g:.12}}).orbit(1),
  s("~ ~ ~ [~ oh]").gain({{g:.16}}).orbit(1),
  n("{{bass}}").struct("t t ~ t t ~ t t t t ~ t t ~ t t").scale("{{scaleLow}}").s("sawtooth").decay(.14).sustain(.2)
    .lpf(sine.range(400, 1600).slow(4)).gain({{g:.34}}).orbit(2),
  n("{{prog}}").struct("t ~ ~ t ~ ~ t ~").scale("{{scale}}").s("supersaw").unison(3).decay(.2).sustain(0)
    .lpf({{lpfHi}}).room(.3).gain({{g:.20}}).orbit(3),
  n("{{motif}}").fast(2).scale("{{scaleHigh}}").s("{{lead}}").decay(.12).sustain(.3).every(2, x => x.slow(2))
    .delay(.25).delayfeedback(.3).gain({{g:.15}}).orbit(4)
)
hyper:
stack(
  n("{{arp}}").fast(2).scale("{{scaleHigh}}").s("square").decay(.08).sustain(0)
    .lpf(sine.range(800, 5000).fast(2)).pan(sine.range(.1, .9).fast(2)).gain({{g:.12}}).orbit(1),
  n("{{prog}}").scale("{{scale}}").s("supersaw").unison(4).attack(.4).sustain(.9).release(1)
    .lpf(sine.range({{lpfLo}}, 6000).slow(2)).room(.5).gain({{g:.22}}).orbit(2),
  n("{{bass}}").struct("t*8").scale("{{scaleLow}}").s("sawtooth").decay(.1).sustain(.3).lpf(1200).gain({{g:.28}}).orbit(3),
  s("bd*2").gain({{g:.40}}).orbit(4),
  s("hh*8").hpf(8000).gain(sine.range({{g:.04}}, {{g:.14}}).fast(4)).orbit(4)
)
port_core:
stack(
  s("bd ~ ~ ~ bd ~ ~ ~").gain({{g:.32}}).orbit(1),
  s("~ ~ cp ~").room(.3).gain({{g:.20}}).orbit(1),
  s("hh*8").hpf(6500).gain("{{g:.06}} {{g:.12}}").orbit(1),
  n("{{prog}}").scale("{{scale}}").s("triangle").attack(.05).decay(.5).sustain(.4).release(.8).room({{room}}).gain({{g:.18}}).orbit(2),
  n("{{bass}}").struct("t ~ ~ t ~ ~ t ~").scale("{{scaleLow}}").s("sine").decay(.4).sustain(.3).gain({{g:.30}}).orbit(3),
  n("{{motif}}").slow(2).scale("{{scaleHigh}}").s("{{lead}}").attack(.02).decay(.3).sustain(.2)
    .delay(.35).delayfeedback(.3).pan(sine.range(.35, .65).slow(8)).gain({{g:.12}}).orbit(4)
)
port_frontier:
stack(
  s("bd ~ ~ ~ ~ ~ bd ~").gain({{g:.30}}).orbit(1),
  s("~ hh ~ ~ ~ hh ~ hh").hpf(5000).gain({{g:.08}}).orbit(1),
  n("{{arp}}").scale("{{scale}}").s("pulse").decay(.18).sustain(0).lpf(perlin.range({{lpfLo}}, {{lpfHi}}).slow(6))
    .delay(.4).delayfeedback(.4).gain({{g:.14}}).orbit(2),
  n("{{bass}}").scale("{{scaleLow}}").s("triangle").attack(.1).sustain(.8).release(1).gain({{g:.28}}).orbit(3),
  n("{{motif}}").slow(4).scale("{{scaleHigh}}").s("sine").attack(.3).release(1.5).room({{room}}).gain({{g:.12}}).orbit(4)
)
port_pirate:
stack(
  s("bd ~ bd ~ bd ~ bd ~").gain({{g:.44}}).orbit(1),
  s("~ sd ~ [sd sd]").gain({{g:.30}}).orbit(1),
  s("[~ oh]*2").hpf(5000).gain({{g:.12}}).orbit(1),
  n("{{bass}}").struct("t ~ t t ~ t ~ t").scale("{{scaleLow}}").s("sawtooth").lpf(perlin.range(250, 900).slow(4))
    .decay(.2).sustain(.3).gain({{g:.34}}).orbit(2),
  n("{{motif}}").scale("{{scale}}").s("square").decay(.15).sustain(.1).lpf(1400).sometimesBy(.3, x => x.fast(2))
    .room(.25).gain({{g:.12}}).orbit(3)
)
win:
stack(
  n("{{prog}}").scale("{{scale}}").s("supersaw").unison(4).attack(.3).sustain(.9).release(2.5).lpf({{lpfHi}}).room(.6).gain({{g:.26}}).orbit(1),
  n("{{arp}}").scale("{{scaleHigh}}").s("triangle").decay(.2).sustain(.1).delay(.3).delayfeedback(.4).gain({{g:.16}}).orbit(2),
  n("{{motif}}").scale("{{scaleHigh}}").s("{{lead}}").attack(.04).release(.8).room(.5).gain({{g:.18}}).orbit(3),
  n("{{bass}}").scale("{{scaleLow}}").s("sine").decay(.8).sustain(.5).gain({{g:.30}}).orbit(4),
  s("bd ~ ~ ~ bd ~ ~ ~").gain({{g:.36}}).orbit(5),
  s("~ ~ cp ~").room(.4).gain({{g:.18}}).orbit(5)
)
loss:
stack(
  n("{{prog}}").slow(2).scale("{{scale}}").s("sine").attack(2).sustain(.8).release(4).lpf({{lpfLo}}).room(.8).gain({{g:.24}}).orbit(1),
  n("{{motif}}").slow(4).scale("{{scale}}").s("triangle").attack(.4).release(2).delay(.5).delayfeedback(.5).gain({{g:.12}}).orbit(2),
  n("{{bass}}").slow(2).scale("{{scaleLow}}").s("sine").attack(1).sustain(1).release(3).gain({{g:.26}}).orbit(3)
)
```
8. **portSituation(dock).** Returns `'port_pirate'` if `dock.clan` is truthy, else `'port_core'` if `dock.tech ≥ 6`, else `'port_frontier'`.
9. **flightSituation(sim).** Returns `'hyper'` if `sim.jump && sim.jump.charge > 0`; else `'combat'` if `sim.alert ≥ 0.6`; else `'tension'` if `sim.alert ≥ 0.25`; else `'cruise'`.
10. **Choosing parameters (flow).**
    - title: `paramsFor(seed, 0, 'league')`, where seed is the last-played seed or `'title'`.
    - Docked: the archetype of the dock's owner faction (`'pirate'` for a clan dock, `'frontier'` when the system is unowned).
    - In flight: the archetype of the system owner.
    - win and loss: the parameters of the current galaxy.

**Uses:** `ST.rng.stream`, `ST.util.clamp`, `ST.util.round`.

### ST.music (ui/js/desktop/apps/startrader/music.js)

**Purpose:** the host side of the sandboxed Strudel frame. It creates the frame lazily, queues and debounces situation changes, controls volume, mute, suspend and unlock, and tears everything down.

**Public API**
```js
ST.music = {
  create(opts) → Music,
  PROTOCOL: 1                 // API addition (constant, used by tests)
};
// opts: { host: HTMLElement (container for the frame; flow places it inside .stt-app),
//         src = '/api/desktop/startrader/strudel', volume = 0.6, muted = false,
//         label: string (in-frame button text, t('startrader.music.enable')), title: string (frame title),
//         onChange(stateObj), timers = { setTimeout, clearTimeout, now } (default window/performance) }
// Music = {
//   setSituation(name, params, o = { immediate: false }) → boolean (true = a change was scheduled)
//   setVolume(v 0..1), setMuted(bool), suspend(), resume(),
//   unlock(),                                   // API addition: best-effort re-play from a parent gesture
//   state() → { state, situation, target, request, gainMode, frame, volume, muted, failures }
//   dispose()
// }
// state: 'off'|'loading'|'playing'|'blocked'|'suspended'|'error'|'unavailable'
// state().frame is a boolean (frame present); target is the target code string or null.
```

**Rules**
1. **Frame.** It is created on the first scheduled play while `!muted && volume > 0`:
   - Attributes: `iframe.sandbox = 'allow-scripts'`, `allow = 'autoplay'`, `referrerPolicy = 'no-referrer'`, `className = 'stt-music-frame'`, `title = opts.title`, `hidden = true`, `tabIndex = -1`, `src = opts.src`.
   - It is appended to `opts.host`. There is never more than one frame per instance. The state becomes `'loading'`.
2. **Message protocol, host → frame.** Messages are sent with `frame.contentWindow.postMessage(msg, '*')`: the opaque origin cannot be named, and the messages carry only pattern code and numbers.
   - `{ startrader: 1, type: 'play', request, code, label }`
   - `{ startrader: 1, type: 'volume', request, value }` (value 0..1 is the final linear gain)
   - `{ startrader: 1, type: 'stop', request }`
   - `request` is a per-instance counter of safe integers starting at 1, incremented for each `play`. `volume` and `stop` carry the current value.
3. **Message protocol, frame → host.** Accepted only when `event.source === frame.contentWindow && event.origin === 'null' && data.startrader === 1`. Types are `ready | playing | sound | error`.
   - `ready` is accepted once per frame. Its `message` is `'gain:native'` or `'gain:code'` and sets `gainMode`.
   - The other types are accepted only when `data.request` is the request currently in flight, or, for `playing` from the button, the last acknowledged request. Anything else is ignored silently.
4. **Queue.**
   - Before `ready`, at most one play is pending (the latest code). On `ready`, the host sends the current volume and then the pending play.
   - Only one play is in flight. A newer code that arrives meanwhile replaces the pending one and is sent when the in-flight request is acknowledged (`playing`, `sound` or `error`).
   - Timeouts: 15 000 ms from frame creation to `ready`, and 8 000 ms from a play to its acknowledgement. On a timeout the frame is removed, `failures++` and the state becomes `'error'`. At `failures ≥ 3` the state becomes `'unavailable'` and no frame is created again for this instance.
5. **setSituation.**
   - Unknown names return false.
   - `code = ST.musicTracks.build(name, gainMode === 'code' ? { ...params, master: level } : params)`. If `code` equals the current target code, it returns false and sends nothing.
   - Scheduling uses the intensity levels cruise 0, tension 1 and combat 2. A decrease between two of those levels is applied only after `DOWNGRADE_HOLD_MS = 6000` without a call at a higher level. Every other change is applied after `DEBOUNCE_MS = 400`, or after 0 ms for title, win, loss, hyper or `o.immediate`. A newer call replaces the scheduled one.
   - While muted, the volume is 0, or the instance is unavailable, the target is recorded but nothing is sent.
6. **Volume.** `level = muted ? 0 : volume² × 0.85`. `setVolume` and `setMuted(false)` post `volume` (the frame ramps over about 250 ms); `setMuted(false)` also re-sends the target play if it was stopped. `setMuted(true)` posts `volume 0` and, 300 ms later, `stop`. A level of 0 is treated like mute.
7. **suspend() and resume().**
   - `suspend()` posts `stop`, sets the state to `'suspended'`, clears `lastPlayedCode` and starts a 60 000 ms timer that removes the frame (state `'off'`; the target is kept).
   - `resume()` cancels that timer. It re-sends `play` with the target if the frame exists, otherwise it creates the frame lazily. `repl.stop()` frees the Strudel scheduler, and a new evaluation restarts it while the frame stays warm.
8. **Blocked audio.** On `sound` the state becomes `'blocked'`, the frame gets `hidden = false`, `tabIndex = 0` and the class `stt-music-frame stt-music-unlock`, and `onChange` fires. The in-frame `#sound` button showing `label` is the guaranteed unlock path. Whether a parent click unlocks the frame's AudioContext is not verified, so `unlock()` only re-posts the target `play` (the frame calls `ctx.resume()` first). On `playing` the frame is hidden again (`hidden = true`, `tabIndex = -1`, class `stt-music-frame`) and the state becomes `'playing'`.
9. **Gain fallback.** When `gainMode === 'code'`, a volume change rebuilds the target with the new `master` and re-plays it after a 250 ms debounce. Evaluation keeps the clock running.
10. **Errors.** On `error`, `console.warn('[startrader] music', message)` is logged once per situation, the code is remembered as bad (it is never re-sent) and the host posts `stop`. The state becomes `'error'` and the frame is kept. The next setSituation with different code plays normally.
11. **dispose().** Posts `stop`, removes the frame, aborts its own `AbortController` (message listener), clears every timer, sets the state to `'off'`, and is idempotent. `onChange` is called after every state change with `state()`.

**Uses:** `ST.musicTracks.build`, `ST.musicTracks.SITUATIONS`, `ST.util.clamp`.

### Frame player (ui/js/desktop/apps/startrader/strudel-player.js) — not in the loader

**Purpose:** runs only inside the sandboxed frame. It initialises Strudel, registers five drum voices, owns the master level and speaks the StarTrader protocol.

**Public API:** none (a top-level async IIFE). Message shapes are those of ST.music rules 2 and 3.

**Rules**
1. **Header.** Line 1 is exactly `// SPDX-License-Identifier: AGPL-3.0-or-later`. Line 2 is `// StarTrader music: Strudel runs only in this opaque-origin, network-disabled frame.` Then comes `(async function () { 'use strict'; … })();`. The file contains no `fetch`, `XMLHttpRequest`, `import(`, `http://` or `https://`.
2. **Startup.**
   - `origin = document.querySelector('meta[name="startrader-parent"]').content`.
   - `send(type, extra) = parent.postMessage({ startrader: 1, type, ...extra }, origin)`.
   - `repl = await strudel.initStrudel({ onEvalError: e => send('error', { request, message: String(e.message).slice(0, 500) }) })`.
   - `registerDrums()`, then `ctx = strudel.getAudioContext()`.
   - Wrap `ctx.audioWorklet.addModule` so that `data:text/javascript;base64,` URLs become temporary `blob:` URLs, revoked in `finally`.
   - `await strudel.initAudio({ maxPolyphony: 64 })`, then restore the original `addModule` in `finally`.
3. **Drum voices.** All are registered with `strudel.registerSound(name, (time, value, ended) => voice, { type: 'synth' })`. Each voice uses `t = max(time, ctx.currentTime)` and `d = value.decay > 0 ? max(.015, value.decay) : default`, and returns `{ node, nodes: { source }, stop(endTime) }`. Cleanup disconnects every node on the anchor's `onended`, then calls `ended()`.
   - **bd:** `strudel.getSound('sbd').onTrigger(time, { attack: .001, sustain: 0, release: .02, ...value, decay: value.decay ?? .26, pdecay: value.pdecay ?? .06, penv: value.penv ?? 30 }, ended)`.
   - **sd:** out gain .6. Triangle 320→165 Hz in .04 with gain .55→.0001 in .09. Noise → HP 350 → BP 1800 Q .7, gain .75→.0001 over d. Default d .15; ends at `t + max(d, .09) + .02`.
   - **hh / oh:** out .55. Noise ×.65 plus squares 5400 and 7900 Hz ×.12 → HP 7500 Q .9; envelope 1→.0001 over d. Default d is .045 for hh and .28 for oh.
   - **cp:** out .62. Noise → BP 1250 Q 1.5. Envelope .95→.18 by .0105, .95 at .011, →.22 by .0215, 1 at .022, then →.0001 over d. Default d .16.
4. **Master level.**
   - `node = strudel.getSuperdoughAudioController?.()?.output?.destinationGain`. It is valid if `node.gain.setTargetAtTime` is a function. The node is looked up again on every apply because `output.reset()` replaces it.
   - `level` starts at .306 (0.6² × 0.85).
   - Applying a level means `cancelScheduledValues(now)`, then `setTargetAtTime(level, now, .08)` (ramp) or `setValueAtTime(level, now)` (instant).
   - The level is applied instantly after `initAudio` and after every successful evaluation, and with a ramp on every `volume` message.
   - **Rejected alternative:** shadowing `ctx.destination`. The bundle's output class reads `destination.maxChannelCount` and writes `destination.channelCount`. A GainNode has no `maxChannelCount`, so the write would throw `NotSupportedError` unless a full Proxy were used.
   - **Fallback:** if the node is invalid, `ready` reports `'gain:code'` and the host bakes the level into the pattern gains (ST.music rule 9).
5. **Ready.** `send('ready', { request: 0, message: 'gain:' + (node ? 'native' : 'code') })`.
6. **Validation.** A message is ignored unless all of these hold:
   - `event.source === parent && event.origin === origin && data?.startrader === 1`.
   - `type` is one of `play`, `volume`, `stop`, and `Number.isSafeInteger(data.request)`.
   - For `play`: `typeof code === 'string'` and its UTF-8 byte length is ≤ 65 536.
   - For `volume`: `Number.isFinite(value)` and `0 ≤ value ≤ 1`.
   - `label` is optional. A string is used, cut to 160 characters, and set with `textContent`.
7. **play.**
   - If an evaluation is pending, the message is stored as `queued` (latest wins).
   - Otherwise: `request = data.request`, `pending = true`, set the label on `#sound`, call `ctx.resume().catch(() => {})`, `await repl.evaluate(code)`, and return if `repl.state.error` is set (the error was already sent).
   - On success, apply the level, set `sound.hidden = ctx.state === 'running'`, and send `playing` or `sound` with the request.
   - `finally`: `pending = false`, then run `queued` if one is stored.
8. **volume.** Set `level` and apply it with a ramp. No reply.
9. **stop.** `queued = null` and `repl.stop()`. No reply.
10. **Button.** `sound.onclick` awaits `ctx.resume()`, sets `sound.hidden = ctx.state === 'running'`, and sends `playing` with the current request when the context is running.
11. **Strudel log errors.** `document.addEventListener(strudel.logKey, …)` sends `error` for log entries of type error (the same filter as Synth Studio) while a request is set.

**Uses:** none (browser globals and `window.strudel` only).

### Route (internal/server/startrader_strudel.go, startrader_strudel_test.go, server_routes.go)

**Purpose:** serve the frame document with the same authentication, method, configuration and header rules as the Synth Studio route.

**Public API**
```go
const startraderStrudelPath = "/api/desktop/startrader/strudel"
func startraderStrudelCSP(origin string) string
func (s *Server) handleStarTraderStrudel(w http.ResponseWriter, r *http.Request)
```

**Rules**
1. **CSP** is exactly the Synth Studio CSP with the player path swapped:
   `"sandbox allow-scripts; default-src 'none'; script-src 'unsafe-eval' " + origin + "/js/vendor/strudel/strudel.js " + origin + "/js/desktop/apps/startrader/strudel-player.js blob:; worker-src blob:; connect-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; form-action 'none'; base-uri 'none'; object-src 'none'"`.
2. **Handler order** (copied from `handleSynthStudioStrudel`):
   - `authenticateDesktopPermission(s, w, r, desktopScopeRead)`.
   - Only GET and HEAD; otherwise `Allow: GET, HEAD` and 405.
   - `cfg == nil || !cfg.VirtualDesktop.Enabled` → 503 "Desktop unavailable".
   - `storymakerRequestOrigin(r)` fails → 400 "Invalid host".
   - Headers: CSP, `X-Frame-Options: SAMEORIGIN`, `Content-Type: text/html; charset=utf-8`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), midi=(), serial=(), usb=(), geolocation=()`.
   - HEAD has no body.
3. **Body.** With `o = html.EscapeString(origin)` and `v = html.EscapeString(uiBuildVersion)`:
   `<!doctype html><html><head><meta charset="utf-8"><meta name="startrader-parent" content="O"></head><body style="margin:0;background:transparent"><button id="sound" type="button" style="width:100%;height:100%;min-height:36px;border:0;border-radius:8px;background:#e0752d;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer" hidden>▶</button><script src="O/js/vendor/strudel/strudel.js?v=V"></script><script src="O/js/desktop/apps/startrader/strudel-player.js?v=V"></script></body></html>`
   It contains no inline script.
4. **Registration.** In `internal/server/server_routes.go`, directly after line 675 (`mux.HandleFunc(synthStudioStrudelPath, s.handleSynthStudioStrudel)`), add `mux.HandleFunc(startraderStrudelPath, s.handleStarTraderStrudel)`. This edit is independent of the desktop registration and lands with WP-L.
5. **Vendor source list.** In `scripts/build-strudel-vendor.mjs` line 38, extend the array with `'ui/js/desktop/apps/startrader/strudel-player.js', 'ui/js/desktop/apps/startrader/music.js', 'ui/js/desktop/apps/startrader/music-tracks.js', 'internal/server/startrader_strudel.go'`. Then run `npm run build:strudel-vendor`. `sources.zip` and `manifest.json` change; the `strudel.js` sha256 in the manifest must stay the same. The build has to be re-run after **every** edit of those four files, or `check:strudel-vendor` fails.

**Uses:** none from other WPs. The Go helpers used are `authenticateDesktopPermission`, `storymakerRequestOrigin` and `uiBuildVersion`.

### WP-M registration edits (final wave only)

**Landing rule.** Edits 1–6, 8 and 9 below, the icon (7) and `TestStarTraderRegistration` land together in one final commit. Two conditions must hold first:
- every file in `assets/startrader/modules.json` and the four stylesheets exist;
- `node --check` passes on every module.

Before that commit no shell file mentions `startrader`. The game runs only in the dev harness, which reads `modules.json`. This prevents three failures:
- `TestDesktopAppMaterialsAdoptedByApps` failing on an unreadable sheet (line 691) or on an exemption that no app loads (line 705);
- `loadAppScript('startrader')` rejecting on a missing script;
- a start-menu entry that cannot open.

Every core-file edit is followed by `npm run build:ui` (which regenerates `ui/js/desktop/bundles/main.bundle.js`) and `npm run check:ui`.

1. **`internal/desktop/types.go`.** After line 853 (the `runenpfad` row), add:
   `{ID: "startrader", Name: "StarTrader", Version: "1.0.0", Icon: "startrader", Entry: "builtin://startrader", Runtime: BuiltinRuntime, Category: "games", Description: "Space trading and combat across 64 seeded galaxies: living markets, factions at war, missions, 3D flight with a 2D tactical view and a Strudel soundtrack.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/startrader.svg"}},`
2. **`ui/js/desktop/core/module-loader.js`.** After the `'aura-drift': { … },` block (it opens at line 149 and closes before `infra:`), insert this block. It is the vendor file plus the 69 rows of `modules.json` in order:
```js
        startrader: {
            styles: appStyles('/css/desktop-app-startrader.css', '/css/desktop-app-startrader-screens.css', '/css/desktop-app-startrader-map.css', '/css/desktop-app-startrader-flight.css'),
            scripts: ['/js/vendor/aura-drift/three-runtime.js',
                '/js/desktop/apps/startrader/core.js', '/js/desktop/apps/startrader/rng.js', '/js/desktop/apps/startrader/names.js',
                '/js/desktop/apps/startrader/data-goods.js', '/js/desktop/apps/startrader/data-hulls.js', '/js/desktop/apps/startrader/data-equipment.js',
                '/js/desktop/apps/startrader/data-species.js', '/js/desktop/apps/startrader/galaxy.js', '/js/desktop/apps/startrader/galaxy-routes.js',
                '/js/desktop/apps/startrader/factions.js', '/js/desktop/apps/startrader/diplomacy.js', '/js/desktop/apps/startrader/ships.js',
                '/js/desktop/apps/startrader/economy.js', '/js/desktop/apps/startrader/events.js', '/js/desktop/apps/startrader/npc.js',
                '/js/desktop/apps/startrader/player.js', '/js/desktop/apps/startrader/law.js', '/js/desktop/apps/startrader/missions-data.js',
                '/js/desktop/apps/startrader/missions.js', '/js/desktop/apps/startrader/dialogue-data.js', '/js/desktop/apps/startrader/dialogue-data-port.js',
                '/js/desktop/apps/startrader/dialogue.js', '/js/desktop/apps/startrader/sim.js', '/js/desktop/apps/startrader/sim-weapons.js',
                '/js/desktop/apps/startrader/sim-ai.js', '/js/desktop/apps/startrader/sim-ai-roles.js', '/js/desktop/apps/startrader/sim-traffic.js',
                '/js/desktop/apps/startrader/sim-hails.js', '/js/desktop/apps/startrader/world.js', '/js/desktop/apps/startrader/save.js',
                '/js/desktop/apps/startrader/art.js', '/js/desktop/apps/startrader/portraits.js', '/js/desktop/apps/startrader/planet-art.js',
                '/js/desktop/apps/startrader/ship-art.js', '/js/desktop/apps/startrader/sfx-recipes.js', '/js/desktop/apps/startrader/sfx.js',
                '/js/desktop/apps/startrader/music-tracks.js', '/js/desktop/apps/startrader/music.js', '/js/desktop/apps/startrader/ui-kit.js',
                '/js/desktop/apps/startrader/input.js', '/js/desktop/apps/startrader/hud.js', '/js/desktop/apps/startrader/view2d.js',
                '/js/desktop/apps/startrader/models.js', '/js/desktop/apps/startrader/view3d-sky.js', '/js/desktop/apps/startrader/view3d-planets.js',
                '/js/desktop/apps/startrader/view3d-ships.js', '/js/desktop/apps/startrader/view3d-fx-particles.js', '/js/desktop/apps/startrader/view3d-fx.js',
                '/js/desktop/apps/startrader/view3d-post.js', '/js/desktop/apps/startrader/view3d-hyper.js', '/js/desktop/apps/startrader/view3d-cameras.js',
                '/js/desktop/apps/startrader/view3d.js', '/js/desktop/apps/startrader/ship-viewer.js', '/js/desktop/apps/startrader/map-view.js',
                '/js/desktop/apps/startrader/screens-title.js', '/js/desktop/apps/startrader/screens-menus.js', '/js/desktop/apps/startrader/screens-hub.js',
                '/js/desktop/apps/startrader/screens-market.js', '/js/desktop/apps/startrader/screens-shipyard.js', '/js/desktop/apps/startrader/screens-outfitter.js',
                '/js/desktop/apps/startrader/screens-cantina.js', '/js/desktop/apps/startrader/screens-admin.js', '/js/desktop/apps/startrader/screens-map.js',
                '/js/desktop/apps/startrader/screens-status.js', '/js/desktop/apps/startrader/screens-comm.js', '/js/desktop/apps/startrader/screens-end.js',
                '/js/desktop/apps/startrader/flow-space.js', '/js/desktop/apps/startrader/flow.js', '/js/desktop/apps/startrader/app.js']
        },
```
   There is no `APP_I18N_SECTIONS` entry: `app.js` fetches the game dictionary itself (see "Dictionary"). Later splits go through `modules.json` rule 2.
3. **`ui/js/desktop/core/menus-and-routing.js`.** Directly before `if (appId === 'runenpfad') {` (line 1925), insert:
```js
        if (appId === 'startrader') {
            if (!window.StarTraderApp) {
                window.AuraDesktopModules.loadAppScript('startrader').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.StarTraderApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api, readonly: desktopReadonly(), notify: showDesktopNotification,
                lang: String(window.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase(),
                isActive: () => state.activeWindowId === id
            }));
        }
```
4. **`ui/js/desktop/core/desktop-foundation.js`.**
   - After line 660 (`runenpfad: 'RunenpfadApp',`), add `startrader: 'StarTraderApp',`.
   - After line 424 (`'aura-drift': 'AD',`), add `startrader: 'ST',` (fallback glyph).
   - There is no appIconKeys entry: the icon comes from `logo_path`.
5. **`ui/js/desktop/core/window-shell-runtime.js`.** After line 1375 (`runenpfad: { width: 1180, height: 740 },`), add `startrader: { width: 1280, height: 800 },`.
6. **`ui/js/desktop/core/session-runtime.js`.** In line 1, change `'music-player']` to `'music-player', 'startrader']`.
7. **`ui/img/desktop-icons/startrader.svg`.** Self-contained, < 8 192 bytes, starts with `<svg`, `viewBox="0 0 64 64"`, with no `<script`, `href=`, `<image`, `<foreignObject` or `http`. The drawing:
   - A rounded square (rx 14) with a vertical linearGradient from #0b1230 to #1d2a5c (fill `url(#g)` is allowed).
   - Seven star dots (r 0.6–1.2, white, opacity .5–.9).
   - A planet at (20, 44), r 11, fill #e0752d, with a darker terminator crescent #8a3a14.
   - A tilted ring: ellipse rx 17, ry 4.5, rotated −20°, stroke #ffd59a, width 2.
   - A dashed trade-route arc (stroke #7fd3ff, width 1.5, dasharray "3 3") from the planet to the upper right.
   - A trader ship silhouette pointing up and to the right, centred at (44, 20): a polygon about 16 × 9 in #d8d4c8 with an #e0752d stripe and two engine glows (circles r 2, #ffb060, opacity .9) at the stern.
8. **`ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`.** Add `"desktop.app_startrader": "StarTrader"` (a brand name, identical in all 16) directly after `desktop.app_runenpfad`.
9. **`ui/desktop_app_materials_test.go`.** Add to `desktopAppMaterialsExempt`, after the runenpfad line:
   - `"/css/desktop-app-startrader.css": "theme-independent skin: the StarTrader space game, its title, dock hub and market",`
   - `"/css/desktop-app-startrader-screens.css": "theme-independent skin: StarTrader shipyard, outfitter, cantina, admin, comm and ending screens",`
   - `"/css/desktop-app-startrader-map.css": "theme-independent skin: the StarTrader star map",`
   - `"/css/desktop-app-startrader-flight.css": "theme-independent skin: the StarTrader flight HUD and tactical view",`
   - The test fails if an exempt sheet reads `--vd-mat-`.
10. **Dictionary.** This part can land early, because `ui/lang/startrader` is written by the i18n tool from wave 1 on.
    - `ui/lang/startrader/<code>.json` (16 files, flat `{ "startrader.x.y": "text" }`) is served statically at `/lang/startrader/<code>.json` and shipped by `assets/web-assets.json` (`ui/lang`), exactly like Runenpfad.
    - `app.js` (WP-F) fetches `'/lang/startrader/' + code + '.json?v=' + BUILD_VERSION` with a fallback to `en`.
    - Side effects that are accepted:
      - `internal/i18n` also merges these keys into the server store.
      - The `/api/i18n?sections=startrader` route becomes possible but stays unused.
      - `ui/i18n_conflicts_test.go` requires that no `startrader.*` key exists in another `ui/lang` folder.
      - `ui/i18n_audit_regression_test.go` forbids line breaks that the en value lacks.
    - No other ui test enumerates `ui/lang` sub-folders by name.

### i18n tool (scripts/startrader-i18n.mjs)

**Purpose:** merge the per-WP fragments into the 16 shipped locale files in a stable order, and validate them.

**Public API (CLI)**
```text
node scripts/startrader-i18n.mjs            # write ui/lang/startrader/<code>.json, exit 1 on any problem
node scripts/startrader-i18n.mjs --check    # no writes; regenerate in memory, compare bytes, validate; exit 1 on drift/problem
node scripts/startrader-i18n.mjs --report   # per-locale table: keys, missing, extra, placeholder mismatches
```

**Rules**
1. **Inputs.** `assets/startrader/i18n/<locale>/<wp>.json` for locales `cs da de el en es fr hi it ja nl no pl pt sv zh` and wp `a`…`m` (missing files are allowed). Each file is a flat object of strings.
2. **Key order.** The en fragments in WP order a…m, and within a fragment in file order. Every locale file follows this en order. Output is `JSON.stringify(obj, null, 2) + '\n'` with LF line endings and UTF-8 without BOM.
3. **Key syntax (proposed for Part 0.1).** `KEY_RE = /^startrader(\.[A-Za-z0-9_]+){2,}$/`. Every segment is ASCII letters, digits or underscores, and camelCase segments are allowed, for example `startrader.stat.shieldRegen`, `startrader.news.diplo.pactEnd.0` and `startrader.fmt.Mm`. Keys are case-sensitive, but two keys that differ only in case are an error.
4. **Errors, reported per locale and key:**
   - The same key in two en fragments.
   - A key that does not match `KEY_RE`, or a case-only collision.
   - An empty value, or a value containing U+FFFD.
   - A `\n` in a value whose en value has none.
   - A placeholder set (`/\{(\w+)\}/g`) that differs from the en set.
   - A missing key in a non-en locale.
   - An extra key that is not in en (reported, and dropped from the output).
   - Missing keys are never filled with English.
5. **Size.** Each output file must be ≤ 640 KiB; larger is an error.
6. **Exit codes.** Write mode still writes all 16 files, then exits 1 if any error was reported. `--check` exits 1 on any byte difference or error and prints `stale ui/lang/startrader/<code>.json`.

### Guard test (ui/desktop_startrader_test.go)

**Purpose:** static Go guards for registration, the module list, offline and DOM rules, CSS scope, locale parity and the icon.

**Public API**
```go
var startraderLocales = []string{"cs","da","de","el","en","es","fr","hi","it","ja","nl","no","pl","pt","sv","zh"}
type startraderModule struct{ File, WP, Kind string }
func loadStarTraderModules(t *testing.T) []startraderModule      // parses ../assets/startrader/modules.json
var startraderStateClasses = []string{"is-selected", "is-disabled", "is-hidden", "is-open"}
var startraderKeyRE = regexp.MustCompile(`^startrader(\.[A-Za-z0-9_]+){2,}$`)
func TestStarTraderRegistration(t *testing.T)            // lands in the final wave only
func TestStarTraderModulesExistAndStayOffline(t *testing.T)
func TestStarTraderCoreModulesAreDOMFree(t *testing.T)
func TestStarTraderStylesheetsAreScoped(t *testing.T)
func TestStarTraderClassPrefixes(t *testing.T)
func TestStarTraderLocalesStayInParity(t *testing.T)
func TestStarTraderStrudelIntegrationIsListed(t *testing.T)
```

**Rules**
1. **Registration** (final wave):
   - The `desktop.BuiltinApps()` row has the fields of WP-M edit 1.
   - The icon follows WP-M edit 7.
   - module-loader contains `startrader: {` and the four stylesheet paths. The script paths, parsed in order with the regex `'(/js/[^']+\.js)'` inside that block, equal `vendor` + `base + file` of `modules.json` exactly.
   - Every `modules.json` file and every one of the four stylesheets exists.
   - menus-and-routing contains `if (appId === 'startrader')` and `StarTraderApp.render`.
   - desktop-foundation contains `startrader: 'StarTraderApp'`.
   - window-shell-runtime contains `startrader: { width: 1280, height: 800 }`.
   - session-runtime line 1 contains `'startrader'`.
   - `main.bundle.js` contains `if (appId === 'startrader')`, `startrader: 'StarTraderApp'` and `startrader: { width: 1280, height: 800 }`.
   - All 16 `lang/desktop` files have `desktop.app_startrader == "StarTrader"`.
   - en `lang/startrader` has ≥ 900 keys.
2. **Modules** (from wave 1 on; checks the files that exist):
   - `modules.json` follows its rules 1 and 3: 69 rows at the time of this part, unique files, the stated kinds.
   - Every `.js` file in `js/desktop/apps/startrader/` is listed in `modules.json` or in `frameOnly`. An unlisted file is an error, so a split must be reported before it is committed.
   - Every file has < 1 100 lines; ≥ 1 000 lines triggers `t.Logf` as a warning.
   - Every listed file starts with `/* StarTrader `.
   - These are forbidden everywhere: `.innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `http://`, `https://`, `import(`, `eval(`, `new Function`, `XMLHttpRequest`.
   - `fetch(` is allowed only in `art.js`, `models.js` and `app.js`.
   - `strudel-player.js` must begin with `// SPDX-License-Identifier: AGPL-3.0-or-later` and contain no `fetch(`.
3. **Core modules** (`kind == "core"`, 31 files): these identifiers are absent: `window.`, `document.`, `Math.random`, `Date.now`, `performance.now`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `localStorage`.
4. **CSS** (each of the four sheets that exists):
   - Outside `@keyframes` and `@font-face`, every comma-separated selector (including those inside `@media`) starts with `.stt-app`.
   - No `@import`, no `url(` with a remote target, no `--vd-mat-`, no `[data-theme`, and no class matching `(^|[^A-Za-z0-9_-])\.(cc|ad)-[a-z]`.
   - Every `transition` or `animation` declaration sits inside `@media (prefers-reduced-motion: no-preference)`.
5. **Class prefixes in JS.** This applies to string literals matched by `(?:className|class)\s*[:=]\s*'([^']*)'` and `classList\.(?:add|remove|toggle|contains)\(\s*'([^']*)'`. Every space-separated token must start with `stt-` or be one of the four `startraderStateClasses`. No string literal may match `['"](cc|ad)-[a-z]`.
6. **Locales** (when `lang/startrader/en.json` exists):
   - The 16 `lang/startrader/<code>.json` files parse as `map[string]string`.
   - Their key sets equal en's.
   - Every key matches `startraderKeyRE`; every value is non-empty, contains no U+FFFD, and has the same placeholder set as en.
   - Every literal matching `'startrader\.[A-Za-z0-9_.]+'` in the modules exists in en, except literals ending in `.` (prefixes).
7. **Strudel integration.** `../scripts/build-strudel-vendor.mjs` contains the four paths of route rule 5. `../internal/server/server_routes.go` contains `mux.HandleFunc(startraderStrudelPath, s.handleStarTraderStrudel)`.

### Browser smoke (ui/desktop_startrader_browser_test.go) — final wave

**Purpose:** one gated end-to-end run through the real desktop shell. It uses the existing fixture `desktopAuditBrowserWithAPI` from `ui/desktop_audit_browser_test.go:29`, which loads the real `desktop.html` and bundle, exposes `window.auditTest` and collects `window.fixtureErrors`.

**Public API**
```go
func TestDesktopStarTraderBrowser(t *testing.T)   // gated by AURAGO_RUN_BROWSER_SMOKE=1 (via requirePrecisionBrowserSmoke)
```

**Rules**
1. **Strudel stub.** The handler map registers `"/api/desktop/startrader/strudel"` with a stub page, served without CSP, containing one inline script. It posts `{startrader:1,type:'ready',request:0,message:'gain:native'}` to its parent and answers each `play` with `playing` for the same request.
2. **Steps.** They use only F's state names (`title`, `hub`, `space`) and these debug calls: `newGame`, `world`, `sim`, `launch`, `step`, `snapshot`. Here `D = StarTraderApp.debug`.
   - Remove every localStorage key starting with `aurago.desktop.startrader.`. Write `aurago.desktop.startrader.settings.v1` = `{ music: 0.6, sfx: 0.6, muted: false, quality: 'low', view: '2d', reducedMotion: true, grain: false, controls: 'keys', lastSlot: null }` (2D avoids a headless WebGL dependency).
   - `auditTest.openApp('startrader')`, then wait for `.stt-app[data-stt-state="title"]`.
   - `await D.newGame({ seed: 'smoke-1', scenario: 'trader', name: 'Smoke' })`, then wait for `data-stt-state="hub"`.
   - **Buy, in the page:**
     - `w = D.world()` and `dock = ST.world.dock(w)`.
     - Iterate `ST.goods.LIST` and take the first id with `ST.economy.legality(w, dock, id) === 'legal'` whose 1-unit buy quote `ST.economy.quote(w, dock, id, 1, 'buy')` is available and costs ≤ `w.player.credits` (fields as Part C defines the quote).
     - Store `c0 = w.player.credits`, then `ST.economy.trade(w, dock, id, 1, 'buy')` must report success (Part C result shape).
     - Assert `ST.player.cargoQty(w, id) === 1` and `c0 − w.player.credits` equals the quoted price.
   - **Music check:** poll for up to 5 s until `D.snapshot().music.state === 'playing'`; it must never be `error` or `unavailable`. At most one `iframe.stt-music-frame` exists.
   - `await Promise.resolve(D.launch())` must be `true`. Then wait for `data-stt-state="space"` and a `.stt-app canvas` with `clientWidth > 300`.
   - **Step:** `t0 = D.sim().t`, then `evs = D.step(600)`. Assert `Array.isArray(evs)` and `|D.sim().t − t0 − 10| ≤ 0.1` (600 fixed 1/60 s steps).
   - `D.snapshot().music.state` is not `error` or `unavailable`.
   - Close the window with `auditTest.closeWindow`, then wait until no `.stt-app` and no `iframe.stt-music-frame` remain.
   - `JSON.stringify(window.fixtureErrors) === '[]'`.
3. When `AURAGO_BROWSER_ARTIFACT_DIR` is set, screenshots `startrader-hub.png` and `startrader-space2d.png` are written there.

**Uses:** `StarTraderApp.debug.newGame`, `.world`, `.sim`, `.launch`, `.step`, `.snapshot` (WP-F); `ST.world.dock`, `ST.economy.legality`, `ST.economy.quote`, `ST.economy.trade`, `ST.player.cargoQty`, `ST.goods.LIST`.

### Dev harness (scripts/startrader-dev-server.mjs, ui/testdata/startrader-harness.html) — wave 1

**Purpose:** fast manual and agent iteration without the desktop shell or Go, usable before registration lands.

**Public API**
```text
node scripts/startrader-dev-server.mjs [port] [--real-strudel]   # default port 8794 (PORT env also read), binds 127.0.0.1 only
GET /harness, /harness/  → ui/testdata/startrader-harness.html
GET /harness/modules.json → { modules: [{ path, exists }] }   // vendor + modules from assets/startrader/modules.json
GET /api/desktop/startrader/strudel → stub frame (default) | real frame HTML + the route CSP with origin http://127.0.0.1:<port>
GET anything else        → static file from <worktree>/ui
query: seed, scenario, screen, view (3d|2d), quality (auto|low|medium|high|ultra), lang (2 letters), w, h, run=<js>
```

**Rules**
1. **Server.**
   - Path-traversal guard: the resolved path must stay inside `ui/`; otherwise 403.
   - 404 for missing files.
   - `Cache-Control: no-store`.
   - MIME map: `.html .js .mjs .css .json .svg .png .webp .glb` (model/gltf-binary) `.wasm`.
   - The module list comes from `assets/startrader/modules.json` (`vendor`, then `base + file`), so it works before the loader entry exists.
2. **Stub frame.** Same behaviour as the smoke stub. `--real-strudel` serves the real frame document so that music actually plays (one click in the frame is still needed).
3. **Harness page.**
   - It loads `/css/desktop-app-common.css` and the four game stylesheets (a missing sheet is skipped), then the modules from `/harness/modules.json` in order. A missing file gives `console.warn('[harness] missing', path)` and is skipped.
   - It writes settings `{ quality, view }` merged into `aurago.desktop.startrader.settings.v1` before rendering.
   - It calls `StarTraderApp.render(#host, 'harness', { esc, t: k => k, api: async () => ({}), readonly: false, isActive: () => true, notify: console.log, lang })`.
   - With `seed`, it awaits `debug.newGame({ seed, scenario })`. With `screen`, it calls `debug.goto(screen)` when F provides it; otherwise it logs `[harness] no debug.goto` and ignores the parameter.
   - `run` is evaluated after start with `new Function('ST', 'app', 'debug', code)` and may return a promise.
   - The result goes into `<pre id="harness-out" data-state="pending|ok|error">` as JSON, or as the error message.
   - `#host` is sized by `w` × `h` (default 1280 × 800).
4. Neither file is shipped: `ui/testdata` is not in `assets/web-assets.json`, and `TestShippedWebAssetsLoadNothingExternal` skips `testdata`. `new Function` in the harness is outside the game folder, so the module guard does not apply to it.

**Uses:** `StarTraderApp.render`, `StarTraderApp.debug.newGame`, optional `StarTraderApp.debug.goto` (WP-F).

### Asset check (scripts/test-startrader-assets.mjs)

**Purpose:** check the model pack and ship sprites of Part 0.9 against their budgets.

**Public API**
```text
node scripts/test-startrader-assets.mjs [--allow-missing]
```

**Rules**
1. **Missing pack.** If `ui/3d/startrader/v1/manifest.json` is missing: with `--allow-missing`, print `SKIP startrader model pack not built` and exit 0; without it, fail.
2. **Manifest header.** `version 1`, `units 'metres'`, `forward '+Z'`, `up '+Y'`.
3. **Pack files.**
   - Every `files[]` entry exists, and its `bytes` and `sha256` match the file.
   - The GLB header has magic `glTF`, version 2, and chunk 0 is JSON.
   - Triangles are the sum over mode-4 primitives of `indices.count/3`, or `POSITION.count/3` without indices. The sum must equal the manifest value.
   - Every `.glb` in the directory is listed.
4. **Budgets.**
   - Each ship GLB ≤ 1 310 720 bytes (1.25 MiB) and ≤ 30 000 triangles.
   - `station-ring`, `station-dock`, `station-haven` ≤ 1.5 MiB / 40 000 triangles each; `gate` ≤ 1 MiB / 24 000; `props.glb` (pod + asteroids) ≤ 832 KiB / 13 500, with nodes `pod` and `rock_0`…`rock_3`.
   - `ui/3d/startrader/v1` total ≤ 14 680 064 bytes (14 MiB).
   - `ui/img/startrader/ships` total ≤ 4 194 304 bytes (4 MiB).
   - The whole game ≤ 46 137 344 bytes (44 MiB): models, `ui/img/startrader`, the startrader JS, CSS and `lang/startrader`.
5. **Ships.** `ships` holds exactly the 14 hull ids.
   - Material names come from the GLB JSON chunk: exactly one material, `st_body`, whose base colour texture is embedded with `EXT_texture_webp` (Part 0.9). There is no `COLOR_0`, no Draco and no meshopt extension.
   - The counts of nodes `hp_primary_<n>`, `hp_secondary_<n>` and `hp_turret_<n>` equal `ST.hulls.get(id).slots` (from `loadCore()`) and the manifest `hardpoints` array lengths.
   - `engine_<n>` count ≥ 1 and equal to `engines.length`.
   - `paints` has 1–2 entries; every `rgb` matches `/^#[0-9a-f]{6}$/` and every `hsv` value is in 0..1.
6. **Sprites.** For `top`, `side` and `hero`:
   - The colour and mask files exist with a `RIFF…WEBP` header.
   - Dimensions are parsed from the VP8, VP8L or VP8X chunk; both images equal `w × h`.
   - For `top` and `side`: `mpp > 0` and `length / mpp ≤ h` (top) or `≤ w` (side).

### Docs and guides (WP-M, final wave)

1. **`documentation/startrader.md`** (technical guide). Outline:
   - Overview.
   - File map (modules via `assets/startrader/modules.json`, CSS, Go route, scripts, assets).
   - Determinism and seeds.
   - Data shapes (pointer to the contract).
   - Saves and settings keys.
   - Audio: the sfx bus graph and recipes; the Strudel frame, route, CSP and protocol; the gain fallback; AGPL-3.0-or-later with `ui/js/vendor/strudel/sources.zip` and `LICENSES.md`; rebuild with `npm run build:strudel-vendor`.
   - Art and model pipeline (coordinator kits, `build_startrader_art.py`, budgets).
   - i18n workflow (fragments → `startrader-i18n.mjs`, key syntax).
   - Adding a module split.
   - Dev harness.
   - Tests and commands.
   - Troubleshooting (music `blocked` or `unavailable`, no WebGL → 2D).
2. **Manual chapter 37.** `documentation/manuals/en/37-startrader.md` and `de/37-startrader.md`, with the same heading structure. Sections: Getting started, Controls, Trading, Ships and outfitting, Factions, law and reputation, Missions, Combat, Travel (cruise, jumps, gates), Settings and music, Troubleshooting. Related edits:
   - `documentation/manuals/README.md`: "same 35 chapters" → "same 36 chapters", plus the row `| 37 · StarTrader | [StarTrader](de/37-startrader.md) | [StarTrader](en/37-startrader.md) | … |` after the 36 row.
   - en and de `README.md` index lines `37. [StarTrader](37-startrader.md) — …`.
   - A `| **StarTrader** | … ([Chapter 37](37-startrader.md)) |` row after the Aura Drift row in en and de `04-webui.md` (German `Kapitel 37`).
   - A next-chapter link to 37 at the end of both `36-synth-studio.md`, if they have such a footer.
   - Add `"37-startrader.md"` to `TestNewManualChaptersAreIndexed` and `"| **StarTrader** |"` to both lists in `TestStorymakerAndDesktopAppsAreDocumented` (`internal/audit/desktop_features_docs_test.go`).
3. **`README.md`.** Add a bullet after line 30 (Aura Drift): `- **StarTrader.** … [Guide](documentation/startrader.md) · [Chapter 37](documentation/manuals/en/37-startrader.md)`, plus the short line next to line 139.
4. **`ui/js/desktop/apps/AGENTS.md`** (tracked). Add a `## StarTrader` section before `## AuraPinball` (line 951) covering the folder, `modules.json`, globals, rules (the `stt-` prefix plus the four `is-` state classes), owners, the Strudel frame, tests and commands. Add one cross-reference line in the Synth Studio section (line 789 onward) saying that StarTrader has its own frame route and player that reuse the same `strudel.js`.
5. **New `ui/js/desktop/apps/startrader/AGENTS.md`** (module map, IIFE rule, core sandbox, ownership, harness) and **new `assets/startrader/AGENTS.md`** (Blender kit, art import, i18n fragments, modules.json, rebuild commands). Both are git-ignored and must be added with `git add -f <path>`.

### Texts

- **Scheme.** `startrader.<area>.<name>[.<sub>…]`, matching `KEY_RE` (tool rule 3; camelCase segments allowed). Placeholders are `{name}`; fragments are flat.
- **Areas per WP.** These are guidance only. Uniqueness is enforced by the tool's duplicate-key error, so a WP may add sub-areas such as B's `news.diplo.*`.
  - A: `goods`, `hull`, `equip`, `species`, `stat`
  - B: `galaxy`, `faction`, `diplo`, `news.diplo`
  - C: `economy`, `event`, `news`, `npc`, `player`, `log`, `world`
  - D: `law`, `mission`, `dialogue`
  - E: `sim`
  - F: `ui`, `fmt`, `flow`, `title`, `hub`, `market`, `settings`, `help`
  - G: `shipyard`, `outfitter`, `cantina`, `admin`, `status`, `comm`, `end`
  - H: `map`
  - I: `art`
  - J: `hud`, `input`
  - K: `view3d`
  - L: `music`, `sfx`
- **WP-L keys** (`assets/startrader/i18n/en/l.json`, 6 keys): `startrader.music.enable` "Enable music", `startrader.music.frame_title` "StarTrader music", `startrader.music.blocked` "Music is waiting for a click", `startrader.music.unavailable` "Music is unavailable", `startrader.music.error` "Music stopped: {message}", `startrader.sfx.test` "Test sound".
- **WP-M keys.** Only `desktop.app_startrader` (16 desktop files); no game keys.
- **Estimate.** 1 700–2 400 game keys in total (the guard floor is 900).
- **Who writes what.** Makers write en fragments only. The coordinator's translation pass writes the 15 other locales into `assets/startrader/i18n/<locale>/<wp>.json` and then runs the tool.

### Tests

`scripts/test-startrader-music.mjs` calls `loadCore(['music-tracks'], { need: ['core', 'rng', 'music-tracks'] })`. It loads `sfx-recipes.js`, `sfx.js` and `music.js` in vm with a fake AudioContext, a fake iframe/window and fake timers, and prints `PASS <name>`:
- `tracks-situations-complete`: 10 SITUATIONS, and build works for each.
- `tracks-params-deterministic`: paramsFor is deep-equal on repeat and survives a JSON round trip.
- `tracks-params-ranges`: root, mode and timbres are in their tables; cpm 14..44 after the factors; motif[0] = 0 with ≥ 5 notes; lpfLo < lpfHi.
- `tracks-archetype-variety`: cruise code differs for ≥ 10 of 11 archetypes with the same seed and g.
- `tracks-galaxy-variety`: ≥ 48 distinct (root, mode, cpm) triples over g 0..63 for one archetype.
- `tracks-no-unresolved-tokens`: no `{{`; ≤ 4 096 bytes; balanced `()`, `[]`, `<>` and quotes.
- `tracks-dialect-allowlist`: every call name is in the rule 6 allowlist; every `s()` token is in the sound allowlist; `n()` strings use only `[0-9~ <>\[\],*]`.
- `tracks-mode-overrides`: win is bright, loss is dark, port_pirate is phrygian, tension is not bright.
- `tracks-gain-master`: master 0.5 halves every `{{g:X}}` value.
- `tracks-bad-params-throw`: an unknown situation, root or timbre throws.
- `tracks-port-and-flight-situation`: portSituation and flightSituation thresholds.
- `music-lazy-frame`: no iframe before the first setSituation; exactly one after it.
- `music-queue-until-ready`: nothing is posted before `ready`; then volume and play.
- `music-latest-wins`: three changes during an in-flight play → only the last is sent after the ack.
- `music-no-resend-same-code`: the same situation and params post nothing.
- `music-debounce-and-hold`: 400 ms debounce; a combat→cruise change waits 6 000 ms.
- `music-forged-messages-ignored`: a wrong source, a non-'null' origin or a stale request is ignored.
- `music-volume-mute`: the level curve; mute posts volume 0, then stop after 300 ms; unmute replays.
- `music-suspend-removes-after-60s`: covers suspend, resume and frame removal.
- `music-blocked-unlock`: 'sound' shows the frame with `stt-music-unlock`; 'playing' hides it.
- `music-error-and-unavailable`: a bad code is not re-sent; three timeouts → 'unavailable'.
- `music-dispose-clean`: frame removed, listener gone, timers cleared, idempotent.
- `sfx-recipes-complete`: RECIPES has 42 entries = NAMES (37) + LOOPS (5); every bus is valid; one-shot dur ≤ 3.2.
- `sfx-recipes-load-inert`: loading sfx-recipes.js and sfx.js in vm without `window` throws nothing and creates no context.
- `sfx-names-have-recipes`: every name and loop plays on the fake context without throwing; every voice is stopped by `t0 + dur + 0.05`.
- `sfx-locked-before-unlock`: play returns 0, loop returns null.
- `sfx-polyphony-cap`: ≤ 24 voices, priority stealing, per-name caps.
- `sfx-rate-limit`: a second play of the same name within 30 ms returns 0.
- `sfx-volume-mute`: master gain is `sfx² × 0.9`, or 0 when muted.
- `sfx-event-mapping`: the rule 10 table, the distance cut-off at 2 400, pan clamp, and jumpout stopping jump_charge.
- `player-protocol-static`: the player's SPDX line, meta name, message types, 65 536-byte cap and `getSuperdoughAudioController` call are present; no `fetch`.
- `route-static`: the CSP in `startrader_strudel.go` names both script paths; `startraderStrudelPath` matches music.js's default src.

Go, `internal/server/startrader_strudel_test.go`:
- `TestStarTraderStrudelPlayerPolicy`:
  - Status codes: anonymous 401, invalid token 403, read 200, HEAD 200 with an empty body, POST 405, disabled desktop 503, a Host rejected by `storymakerRequestOrigin` (e.g. `a b`) 400.
  - Headers: the CSP parts, no `allow-same-origin`, XFO, no-store, no-referrer.
  - HTML: the meta, the two `?v=` script srcs, `id="sound"` and no inline script body.
- `TestStarTraderStrudelBrowser` (gated, modelled on `TestSynthStudioStrudelBrowser`): the fixture page loads `core.js`, `rng.js`, `music-tracks.js` and `music.js` and drives `ST.music.create` against the real handler. It clicks `#sound` when blocked and checks:
  - All 10 templates for 2 archetypes evaluate without error.
  - Signal on an AnalyserNode tapped from `destinationGain` inside the frame.
  - Volume 0 → silence.
  - The gain node value equals the level.
  - The 5 drum voices are type `synth`.
  - The frame is cross-origin (SecurityError) and its fetch fails.
  - Forged messages are ignored, and dispose removes the frame.

Go, ui (the guard and smoke tests above): `TestStarTraderModulesExistAndStayOffline`, `TestStarTraderCoreModulesAreDOMFree`, `TestStarTraderStylesheetsAreScoped`, `TestStarTraderClassPrefixes`, `TestStarTraderLocalesStayInParity` and `TestStarTraderStrudelIntegrationIsListed` land in wave 1. `TestStarTraderRegistration` and `TestDesktopStarTraderBrowser` land in the final wave.

**Final verification (coordinator).** On Windows with ignored scratch files, run the Go tests through `scripts/go-test-with-cache.ps1`.
```text
node --check ui/js/desktop/apps/startrader/*.js   (each file)
node scripts/test-startrader-core.mjs && … every scripts/test-startrader-*.mjs suite
npm run test:startrader
npm run check:strudel-vendor
npm run build:ui && npm run check:ui
go test ./ui -run '(?i)(startrader|BuiltinAppNamesExist|AppMaterialsAdopted|LineBudget|ShippedWebAssets|CookieConsent|Translations_NoConflicting|MergedLineArtifacts)'
go test ./internal/server -run '(?i)startrader'
go test ./internal/desktop/...
go test ./internal/audit -run '(?i)(ManualHub|NewManualChapters|DesktopAppsAreDocumented|DocumentationLinks|Readme)'
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestStarTraderStrudelBrowser -timeout 5m
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopStarTraderBrowser -timeout 10m
```

### Risks

- The native master gain depends on bundle internals (`getSuperdoughAudioController().output.destinationGain`). If a vendor update changes them, the player falls back to `gain:code`, where every volume change re-evaluates the pattern. Templates stay correct, but volume changes are coarser.
- Whether a click in the parent unlocks the frame's AudioContext is not verified. Only the in-frame `#sound` button is guaranteed, so flow must give the visible frame a stable, reachable place in the title and HUD.
- `sources.zip` drifts after every edit of the four listed integration files. `npm run build:strudel-vendor` needs `node_modules/@strudel/web` in the worktree, and `check:strudel-vendor` fails until the build is re-run.
- `ui/lang/startrader` is merged into the server i18n store and walked by the conflict and artifact tests. Machine translations with stray line breaks, or a key duplicated in another folder, break repo-wide tests.
- The final-wave landing rule means the real desktop shell sees the game only at the end. Integration bugs between F's shell and the core loader surface late; the harness (wave 1) and one harness smoke per wave are the mitigation.
- Translation volume (about 2 000 keys × 15 locales) is the long pole. The 640 KiB per-file cap may need raising for `hi`, `ja` and `zh` if the dialogue templates grow.

### API additions

- `assets/startrader/modules.json`: the single source of the load order for the loader block, the guard, the kit and the harness, so that a split is one coordinated edit.
- `ST.sfxRecipes.RECIPES` (new file `sfx-recipes.js`, row 35): splits the 42 recipes out of `sfx.js` to stay below 1 000 lines.
- `ST.sfx.NAMES`, `ST.sfx.LOOPS`: let tests and callers enumerate effects.
- `ST.sfx.eventSound(ev, view)`: a pure SimEvent→effect mapping owned by WP-L and testable in Node.
- `Sfx.stats()`: debug and tests (voice count, dropped count).
- `ST.musicTracks.ARCHETYPES`: an exposed table for tests and documentation.
- `ST.musicTracks.portSituation(dock)`: a single rule for choosing the port variant.
- `ST.musicTracks.flightSituation(sim)`: a single rule mapping `sim.alert` and the jump charge to a situation.
- `Music.unlock()`: a best-effort re-play from a parent gesture while blocked.
- `ST.music.PROTOCOL`: protocol version constant for tests.
- `opts.timers`, `opts.label`, `opts.title` on `ST.music.create`: an injected clock for Node tests, and translated frame texts.
- Optional `label` field on the `play` message: the in-frame button text.

### Requests to other work packages

- **Coordinator (Part 0):**
  - Replace the table of 0.4 with the 69 rows of `modules.json` rule 1 (adds `dialogue-data-port.js`, `sim-ai-roles.js`, `sfx-recipes.js`, `view3d-fx-particles.js`, `view3d-cameras.js`, `screens-menus.js`, `flow-space.js`).
  - State in 0.1 that splits go through `modules.json` and that a split file must be listed before it is committed.
  - Add `KEY_RE = /^startrader(\.[A-Za-z0-9_]+){2,}$/` (camelCase allowed, case-only collisions forbidden) to 0.1.
  - Add the `is-selected`, `is-disabled`, `is-hidden` and `is-open` state-class exception to the `stt-` prefix rule in 0.1.
  - Add the paths named in this part to 0.5: WP-L gets `sfx-recipes.js`; WP-M gets `assets/startrader/modules.json` and `scripts/startrader-i18n.mjs`.
  - Grant WP-M one line in `package.json`: `"test:startrader": "node scripts/startrader-i18n.mjs --check && node scripts/test-startrader-music.mjs && node scripts/test-startrader-assets.mjs --allow-missing"`.
  - Grant WP-M edits to `internal/audit/desktop_features_docs_test.go`, `documentation/manuals/**` and `README.md`.
  - Schedule the WP-M registration edits, `TestStarTraderRegistration` and the browser smoke in the final wave.
- **WP-A (kit):** derive `ALL_MODULES`, `CORE_MODULES` and `DOM_MODULES` in `scripts/startrader-test-kit.mjs` from `assets/startrader/modules.json` instead of hard-coded arrays (69 entries, 31 core). `ST.rng.stream` must accept string labels (the archetype), and `ST.util.round(v, digits)` must return a number.
- **WP-C (save):** widen the TextRef key clamp on import to `KEY_RE` above, so that keys such as `startrader.news.diplo.pactEnd.0` survive load.
- **WP-D / WP-E:** create `dialogue-data-port.js` (row 21) and `sim-ai-roles.js` (row 26) as announced, with the standard header. If a part folds one back, it reports this and the coordinator removes the row in the same edit.
- **WP-E:** SimEvents must carry `x, y` on positional events and these fields:
  - `fire {owner, item}`, `hit {target, owner}`, `shield {target}`, `explode {id, hull}`, `jumpin/jumpout {id}`, `dock/launch {id}`, `scoop {id, by}`, `hail {from}`, `crime {by, kind}`, `charge {id}`, `cruise {on}`.
  - `sim.alert` stays 0..1, and `sim.jump.charge` > 0 while charging.
- **WP-F (debug and markers):**
  - Keep `data-stt-state` on `.stt-app` with the states `title`, `hub` and `space`.
  - Keep `StarTraderApp.debug.newGame(opts) → Promise`, `world()`, `sim()`, `launch() → boolean | Promise<boolean>`, `step(n) → SimEvent[]` (fixed 1/60 s per step) and `snapshot().music` = `Music.state()`.
  - Optionally provide `goto(screen)` for the harness.
  - Honour `settings.view = '2d'` at start.
- **WP-F (audio):**
  - Create one `ST.sfx` and one `ST.music` per window, with `host` = an element inside `.stt-app`.
  - On the first pointerdown or keydown (capture), call `sfx.unlock()` and `music.unlock()`.
  - Call `suspend()` and `resume()` on both as the window becomes inactive or hidden and active again.
  - Feed `ST.sfx.eventSound` for drained events (a result may be an array of cues), stop `jump_charge` when `sim.jump` is null, and drive `music.setSituation` from `portSituation` and `flightSituation`.
  - Accept dictionary files up to 768 KiB.
- **WP-F (CSS):** style `.stt-app .stt-music-frame` (220 × 40, bottom-right, z-index above the HUD) and the visible `.stt-music-unlock` state.
- **WP-F, G, H, J:** class tokens in JS are `stt-*` or one of the four state classes `is-selected`, `is-disabled`, `is-hidden`, `is-open` (no other `is-*`). Stylesheets must not contain `--vd-mat-`, must be scoped under `.stt-app`, and must keep motion inside `@media (prefers-reduced-motion: no-preference)`.

### Review notes

- Finding 1 (important, loader list and smoke): resolved. The loader, `modules.json`, guard and kit list now include flow-space.js (before flow.js), screens-menus.js (after screens-title.js), view3d-fx-particles.js (after view3d-ships.js) and view3d-cameras.js (after view3d-hyper.js). The smoke uses `hub`/`space`, `world()`+`ST.economy.trade`, `sim().t` and `snapshot().music`.
- Finding 2 (blocker, split files missing): resolved. There is a 69-row list in the new `assets/startrader/modules.json`, including D's and E's announced files and L's sfx-recipes.js. The guard, harness and kit (request to WP-A) derive from it, a Part 0.4 replacement is requested, and a split is one coordinated edit.
- Finding 3 (blocker, camelCase keys): resolved by allowing `[A-Za-z0-9_]` segments (`KEY_RE`) in the tool, the guard and C's TextRef clamp (request to WP-C), with a 0.1 rule requested. Case-only collisions are an error. No renames are needed in A, B, F or K.
- Finding 4 (important, `is-` classes): resolved by allowing exactly `is-selected`, `is-disabled`, `is-hidden` and `is-open` in guard rule 5. F, G, H and J are told under Requests.
- Finding 5 (important, smoke debug API): resolved. The smoke is rewritten against F's debug calls and states. buy/music/dock/setView are no longer needed; 2D comes from settings written before opening.
- Finding 6 (minor, sfx size and loadCore): resolved. Recipes move to `sfx-recipes.js` (ST.sfxRecipes) loaded before sfx.js, and the suite calls `loadCore(['music-tracks'], { need: ['core', 'rng', 'music-tracks'] })`. The name counts are also corrected (37 one-shots + 5 loops = 42 recipes).
- Finding 7 (minor, early registration breaks repo tests): resolved. All shell edits, the exemptions (the materials test also fails on unused exemptions, line 705), `TestStarTraderRegistration` and the smoke land in one final-wave commit after every file exists. The harness reads modules.json, so it works before that.
- Additional: the asset check now follows Part 0.9 (single `st_body` material with an embedded WebP texture, no `COLOR_0`; `paints` instead of livery fields; budgets for all props).
