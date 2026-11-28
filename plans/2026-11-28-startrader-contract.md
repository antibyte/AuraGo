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

Stylesheets (all loaded by the app entry, all scoped under `.stt-app`): `ui/css/desktop-app-startrader.css` (F: base,
kit, title, hub, market), `…-startrader-screens.css` (G), `…-startrader-map.css` (H), `…-startrader-flight.css` (J).

## 0.5 Work packages and file ownership

| WP | scope | files (besides the modules of 0.4) |
| --- | --- | --- |
| A | foundation, catalogues | `scripts/startrader-test-kit.mjs`, `scripts/test-startrader-core.mjs` |
| B | universe, factions, diplomacy | `scripts/test-startrader-universe.mjs` |
| C | ships, economy, events, NPCs, player, world, save | `scripts/test-startrader-economy.mjs`, `scripts/test-startrader-world.mjs` |
| D | law, missions, dialogue | `scripts/test-startrader-law.mjs`, `scripts/test-startrader-missions.mjs` |
| E | flight simulation | `scripts/test-startrader-sim.mjs` |
| F | app shell, flow, kit, title, hub, market | `ui/css/desktop-app-startrader.css` |
| G | shipyard, outfitter, cantina, admin, status, comm, endings | `ui/css/desktop-app-startrader-screens.css` |
| H | star map | `ui/css/desktop-app-startrader-map.css` |
| I | art runtime and art build | `scripts/build_startrader_art.py`, `scripts/test-startrader-art.mjs` |
| J | input, HUD, tactical view | `ui/css/desktop-app-startrader-flight.css` |
| K | 3D view | `scripts/test-startrader-view3d.mjs` (static checks) |
| L | audio and Strudel route | `ui/js/desktop/apps/startrader/strudel-player.js`, `internal/server/startrader_strudel.go`, `internal/server/startrader_strudel_test.go`, route registration, `scripts/build-strudel-vendor.mjs` source list, `scripts/test-startrader-music.mjs` |
| M | registration, harness, guards, i18n tooling, docs | `internal/desktop/types.go`, `ui/js/desktop/core/{module-loader,menus-and-routing,desktop-foundation,window-shell-runtime,session-runtime}.js`, generated `ui/js/desktop/bundles/main.bundle.js`, `ui/img/desktop-icons/startrader.svg`, `ui/desktop_app_materials_test.go`, `ui/desktop_startrader_test.go`, `ui/desktop_startrader_browser_test.go`, `scripts/startrader-dev-server.mjs`, `ui/testdata/startrader-harness.html`, `scripts/startrader-i18n.mjs`, `scripts/test-startrader-assets.mjs`, `ui/lang/startrader/*.json`, `ui/lang/desktop/*.json` (one key), docs and guides |

Each WP also owns `assets/startrader/i18n/en/<wp-letter>.json` (lower case, for example `c.json`).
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
