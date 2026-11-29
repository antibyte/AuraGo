# StarTrader — design

Date: 2026-11-28. Status: approved by the user in chat (art style B "1970s airbrush", free flight, full scope,
music through the Strudel engine that Synth Studio uses).

StarTrader is a new first-party Virtual Desktop game (app id `startrader`, window global `StarTraderApp`, category
`games`). It is a space trading simulation in the tradition of the classic open-ended traders: the player flies a
ship between the worlds of a huge procedural universe, buys low and sells high, meets pirates, other traders and the
space police, and may live as an honest merchant, a smuggler, a bounty hunter or a pirate. Most of the game is 2D
(illustrated screens). Flight, combat and hyperspace are shown in real-time 3D, with a 2D tactical view of the very
same simulation.

## 1. Pillars

1. **A universe that is never the same twice.** Everything (galaxies, systems, worlds, factions, wars, prices,
   merchants, missions, news, even the music keys) comes from one seed through deterministic generators.
2. **Merchants and goods are the stars of the 2D game.** Every world has a persistent merchant with a face, a
   species, a temper and tastes. Goods are lavish illustrated objects, not table rows.
3. **Ships are real objects.** Every hull is one Blender model. The 3D scene uses its GLB; every 2D picture of the
   ship (shipyard, blueprint, tactical sprite, target display) is rendered from that same model, with the same
   livery zones. 2D and 3D therefore always agree.
4. **Slightly retro, breathtaking.** Art direction "1970s science-fiction paperback airbrush": used-future
   machinery, bold striped and checkered liveries, saturated skies, print grain. Real-time 3D uses physically based
   shading, bloom and film grain rather than pixel filters.
5. **Careers emerge from systems, not from menus.** Law is per faction, crimes need witnesses, wars make piracy
   legal with a letter of marque. Nothing forces a role.

## 2. Core loop

Dock (hub) → Market / Shipyard / Outfitter / Cantina / Admin → Star map (plot a route) → Launch → fly in the star
system in real time (traffic, hails, combat) → reach a jump point → hyperspace → arrive → fly to a world → dock.

Time: a stardate counter in days with fractions. Docked actions cost no time. Flight advances time continuously
(1 game hour per 6 real seconds at ×1). A hyperspace jump costs fuel and `1 + distance/40` days. Economy, faction
and mission clocks tick per day.

## 3. Universe

All randomness in the simulation comes from named, seeded streams (`ST.rng.stream(seed, ...labels)`); `Math.random`
is allowed only for purely visual effects.

- **Universe seed**: a string (default: three random words). 64 galaxies on a jittered 8×8 "cosmic web" grid.
- **Galaxy** `g` (generated lazily, cached, max 3 in memory): name, shape (two-arm spiral, four-arm spiral, barred,
  elliptical, ring, irregular, cluster), 60–110 star systems in a 1000×1000 unit square, a colour palette for nebulae
  and sky, a tech bias and a danger bias. Galaxies are linked by **gates**: each galaxy has 2–4 gate systems, the
  gate graph is connected (grid-neighbour spanning tree plus extra links).
- **Star system**: position, star class (O B A F G K M, white dwarf, neutron star, binary), 2–9 bodies, 1–4
  **dockables** (settled planets, moons, ring stations, asteroid bases), an asteroid belt in 40 %, owner faction or
  none, security 0–5, traffic 0–5.
- **Body types**: terran, ocean, desert, jungle, ice, tundra, lava, barren, toxic, gas giant, city world; plus the
  dockable-only kinds ring station and asteroid base.
- **Dockable**: tech level 0–9, government (democracy, corporate, monarchy, theocracy, military, commune, anarchy,
  pirate), economy (agri, mining, industrial, refinery, hightech, tourism, military, research, trade hub, frontier,
  pirate haven), population magnitude, services (market always; shipyard tier 0–3; outfitter tier 0–3; cantina;
  admin), one persistent merchant, 0–2 regional specialties (a base commodity under a generated local name with a
  price bonus elsewhere).
- **Jump graph**: a jump is possible when the distance is within the drive range (60–220 units) and enough fuel is
  aboard (`distance × hull fuel rate`). A minimum spanning tree of **hyperlanes** is always jumpable at a fixed fuel
  cost regardless of range, so no system can strand the player. Gate travel needs a gate fee or a permanent gate
  pass and leads to the linked gate system of the neighbouring galaxy.
- Scale: about 5 400 systems and 13 000 dockables. Nothing is stored for places the player has not touched.

## 4. Factions

- Per galaxy 4–7 **major factions** from nine archetypes (league, empire, republic, technocracy, theocracy,
  syndicate, union, nomads, clans) plus 1–3 **pirate clans**. Each faction has a generated name, an ethos vector
  (lawful, militarist, open), livery colours A and B and a glow colour, an emblem (one of 24 emblem images, tinted),
  a capital and a territory grown from the capital over the jump graph. Some systems stay unclaimed frontier.
- **Relations** `R[a][b]` in −100…100: war ≤ −60, hostile ≤ −20, neutral, friendly ≥ 20, allied ≥ 60.
- **Diplomacy simulation** in epochs of 10 days per galaxy, deterministic from seed and epoch index, advanced lazily
  when the player is in or re-enters the galaxy: border incidents, trade pacts, war declarations, front movement
  (contested border systems change owner), war exhaustion, ceasefires, alliances. Every event yields a news item.
- Effects: prices (war raises weapons, munitions, medicine, alloys; lowers luxuries), tariffs, security and traffic,
  navy presence, embargoes (goods from an enemy count as contraband), docking permission, mission offers.
- Each faction runs its own **police** (hulls `lancer`, `warden`) and in wartime a **navy** (`bastion`), all in the
  faction livery.
- **Player reputation** per faction and per pirate clan, −100…100.

## 5. Economy

- 36 commodities in seven categories: basics (water, grain, protein, textiles), raw (ore, rare metals, crystals,
  fuel gas, biomass), refined (alloys, fuel cells, chemicals, polymers), manufactured (machinery, tools,
  electronics, robots, medicine, consumer goods, ship parts), luxury (spices, spirits, art, gems, exotic fabrics,
  exotic creatures), high tech (AI cores, quantum chips, antimatter, nanites), restricted (small arms, munitions,
  combat drones) and illegal (dreamdust, stolen data, forbidden relics).
- Per dockable and commodity: equilibrium stock `S0` from economy type, population and tech; current `stock`;
  `price = base × (S0/stock)^elasticity × tech factor × event factor`, with a buy/sell spread of 4–10 % that the
  merchant's temper, the player's reputation and haggling move.
- Stocks drift back to equilibrium day by day with seeded noise; only touched markets are stored (pruned when they
  have relaxed). The player's trades move the stock, so no route is an infinite money pump.
- **Events** (shortage, surplus, festival, plague, strike, boom, blockade, war demand) come from a seeded timeline
  and from the faction simulation, last 5–30 days, appear in the news within information range and as cantina
  rumours (a share of rumours is wrong).
- **Legality** depends on government and faction: restricted goods need a permit or a lax government; illegal goods
  sell only on black markets (anarchy, pirate, corrupt worlds) at high prices. Stolen cargo is "hot": lawful
  markets pay less and may report it, fences pay well.
- **Haggling**: once per commodity and visit. The merchant's temper (generous, greedy, shrewd, naive, hot-tempered,
  jovial) and mood decide between a better price, no change and an insult that worsens the spread for the visit.

## 6. Ships and equipment

Fourteen hulls, all built in Blender (section 14):

| id | role | cargo | notes |
| --- | --- | --- | --- |
| `sparrow` | starter shuttle | 10 | cheap, fragile |
| `mule` | light freighter | 28 | boxy workhorse |
| `drifter` | smuggler runner | 18 | fast, two hidden holds |
| `packhorse` | medium freighter | 55 | container spine |
| `caravel` | armed merchantman | 45 | 3 hardpoints, turret |
| `leviathan` | bulk hauler | 130 | slow giant |
| `argosy` | trade flagship | 220 | end-game trader |
| `stiletto` | yacht / explorer | 16 | longest jump range |
| `wasp` | light fighter | 4 | agile |
| `corsair` | pirate raider | 14 | pirate signature hull |
| `marauder` | heavy pirate frigate | 36 | boarding specialist |
| `lancer` | police interceptor | 6 | buyable at high reputation |
| `warden` | patrol corvette | 20 | buyable at high reputation |
| `bastion` | navy cruiser | 40 | capital ship, late purchase |

Stats per hull: hull points, base shield, energy, top speed, acceleration, turn rate, cargo, fuel capacity, fuel
rate, base jump range, hardpoints (primary, secondary, turret), utility slots, mass, price, minimum tech, livery
zones, hardpoint positions (exported from the model).

Equipment (about 40 items): primary weapons (pulse laser, beam laser, plasma cannon, railgun, ion disruptor, flak),
secondaries (seeker missile, torpedo, EMP missile, mines), turrets, shields Mk1–3, armour Mk1–3, ECM, point
defence, engine boosters Mk1–3, afterburner, jump drives Mk1–3, fuel scoop, cargo racks, hidden compartment, cargo
scoop, tractor beam, scanners Mk1–3, trade computer, auto-repair drones, escape pod, docking computer, cloak, gate
pass. The player may also buy a paint job (own livery colours A/B and glow).

## 7. Flight simulation

A deterministic 2D-plane simulation at a fixed 60 Hz step (`ST.sim`), DOM-free, drawn either in 3D or in 2D.

- A system is a disc of radius about 20 000 units; star in the centre; bodies on fixed orbits; dockables have a
  landing radius; jump is possible beyond 2 500 units from any body after a 3 s charge.
- Ships have position, heading, velocity, thrust, turn rate and soft drag (arcade, not Newtonian). **Cruise** (×8
  speed) works while no hostile is within mass-lock range; **autopilot** flies to a body or to the jump point;
  **time warp** ×4 when safe.
- Up to about 40 ships live in a system: traders on routes between worlds and jump points, police patrols, pirates
  lurking near belts and lanes, navy groups in war zones, bounty hunters when the player is wanted. A traffic
  manager spawns and removes them by security, traffic, war state and day.
- AI states: idle, travel, dock, jump out, patrol, scan, pursue, attack, flee, escort, loot, wait for answer.
- Weapons: bolts, beams (damage over time inside an arc), homing missiles, mines; fixed guns get a ±6° aim assist,
  turrets track on their own. Energy feeds guns and regenerates; shields regenerate after a pause; hull damage stays
  until repaired. Ion damage disables a ship, which can then be boarded. Destroyed ships drop cargo pods that are
  scooped by flying over them.
- Controls: keyboard (W/A/S/D or arrows, Space fire, F secondary, R next hostile, T nearest, Tab cycle, H hail,
  L dock, J jump, P autopilot, C cruise, M map, V view, B board, Esc pause), mouse aim in the tactical view, gamepad,
  touch overlay.

## 8. Encounters, law and careers

- **Hails** pause the simulation and open the comm panel (portrait, text, choices). Dialogue is data: nodes with
  conditions, text keys and effects; temper variants; outcomes change the simulation (attack, flee, pay, drop
  cargo), the player (credits, cargo, reputation, legal state) and the news.
  - Pirates demand cargo or a toll: pay, surrender cargo, bluff, call for help, flee, fight.
  - Police scan for contraband: comply (hidden compartments may hide it), bribe (works with corrupt governments),
    run, fight.
  - Traders greet, offer deals in space, ask for help or, when the player turns pirate, are told to drop cargo
    (comply, flee or fight by temper and strength).
  - Others: distress calls (rescue or trap), derelicts, bounty hunters, navy warnings in war zones, smuggler offers.
- **Law is per faction.** Status: clean, offender (fine), wanted (bounty; police demand surrender), fugitive (shot on
  sight, docking refused). Crimes: smuggling, refusing a scan, assault, piracy, murder, attacking police. A crime
  counts only when a lawful witness is in sensor range or a victim survives. Fines are paid at the admin office;
  bounties decay slowly; bribes and forged papers exist on shady worlds. A **letter of marque** from faction A makes
  attacks on ships of A's wartime enemies legal for A.
- **Pirate life**: clan reputation, pirate havens with fences and black markets, raids. **Bounty hunting**: wanted
  pirates carry bounties paid at admin offices.

## 9. Missions

Cantina board and faction offices generate contracts from templates with a giver (portrait), a reward from
distance, danger and deadline, reputation effects and failure penalties: courier, cargo supply, passenger, bounty
hunt, smuggling run, escort, rescue, blockade run, privateer contract, pirate raid, reconnaissance, and three-step
chains (for example the missing freighter). At most 6 active missions.

## 10. Progression and endings

- Trade rank (lifetime profit), combat rank (kills), notoriety; a captain's log with automatic entries.
- Start scenarios: trader (`sparrow`, 2 000 credits, safe hub), smuggler (`drifter`, debt, low security), bounty
  hunter (`wasp`), pirate (`corsair`, wanted by one faction, clan standing).
- Difficulty: easy (ship is returned at the last port), normal (escape pod or load the autosave), hard (iron man).
- Goal: buy a Trade Dynasty charter (25 million credits) → victory screen with the career in numbers; play goes on.

## 11. 2D screens

Illustrated DOM screens over full-bleed art; class prefix `stt-` (no `cc-`, no `ad-`):

title, new game, dock hub (spaceport backdrop for the body type, world header with faction emblem, tabs), market
(merchant card with moods and speech, goods cards with icon, prices, stock, trend, own cargo and average cost,
quantity stepper, haggle, back room for black markets), shipyard (hero render in the chosen livery, spec bars,
comparison, blueprint side view, live 3D turntable), outfitter (top-view blueprint with slot markers at the real
hardpoints), cantina (bartender, rumours, mission board), admin (law, reputation, bank loan, insurance, bounties,
letters of marque, gate pass), star map (system, galaxy with political / economy / security / price overlays and a
route planner, universe with gates), ship status, news and log, comm overlay, flight HUD (radar, target panel with
the target's top sprite in its livery, bars, navigation, mode flags, messages, touch controls), pause and settings,
game over, victory.

Fonts: only fonts already shipped in `ui/fonts` (Barlow Condensed for headlines, Share Tech Mono for data).

## 12. 3D presentation

- three.js through the existing bundle `ui/js/vendor/aura-drift/three-runtime.js` (`window.AuraDriftThree`,
  three 0.186.1 with GLTFLoader, EffectComposer, UnrealBloomPass, ShaderPass, OutputPass, SMAA/FXAA). No second
  three build. GLBs are uncompressed (no Draco/meshopt decoder is in that bundle).
- Scene per system: star (emissive sphere, corona, flare, light), planets (spheres textured from the procedural
  planet painter, cloud shell, atmosphere rim, rings), stations and gates (GLB), instanced asteroid belt, sky
  (star points, nebula dome in the galaxy palette), ships (GLB clones with livery materials), engine plumes and
  trails, bolts, beams, missiles with smoke, shield ripples, explosions (generated sprite sheets plus particles,
  flash and shockwave), cargo pods.
- Cameras: chase (default), cinematic orbit for launch, docking and jumps, free look. Hyperspace is a 3 s tunnel
  shader in the galaxy palette. Post: bloom, vignette, film grain, grade per galaxy.
- Quality tiers low / medium / high / ultra with a frame-time governor like Aura Drift's; software GL or a lost
  context falls back to the 2D tactical renderer. The 2D tactical view is always available (key V).
- **Planet painter**: one deterministic generator makes an equirectangular texture per body from its seed. The 3D
  sphere uses it as a map; 2D screens draw the same texture as a lit sphere on canvas. Both views show the same
  planet.

## 13. Generated images (Codex CLI, style B)

About 96 shipped images, WebP, under `ui/img/startrader/`, with prompts and provenance under `assets/startrader/art/`:
key art (title, game over, victory) and logo; 12 spaceport backdrops (one per body kind); 7 room backdrops (cantina
×3, shipyard ×2, admin, outfitter); 40 character sheets with four expressions each (neutral, talking, pleased,
annoyed) for merchants of ten species, pirates, police, navy, bartenders, shipwrights and officials; 36 goods icons
(4 sheets of 9); about 40 equipment icons (5 sheets); 24 faction emblems (3 sheets, neutral metal so they can be
tinted); 6 effect sheets (two explosions, shield hit, impact, smoke, warp flash); 12 event illustrations; star map
backgrounds, plus the design sheets and beauty views of the ships (section 14).

## 14. Ship models (VARCO 3D, Blender) and ship pictures

- Every ship and structure starts as one painted design sheet with exact top, side and front views; a rear view
  and a three-quarter beauty view are painted from that sheet.
- The 3D model comes from VARCO 3D image-to-3D with the three-quarter painting as its reference (one generation
  per model, own texture). In Blender 5.2 LTS (headless, `assets/startrader/build_ships.py`) the model is turned
  and scaled until its outlines fit the registered top, side and front views, reduced to the triangle budget and
  exported as `ui/3d/startrader/v1/ship-<id>.glb` with one material and an embedded texture.
- A fallback path needs no VARCO: `ship_carve.py` carves the volume from the three silhouettes and the build
  projects the painted views onto it. It is weaker on open frames and concave shapes.
- The 2D pictures `top` (nose up) and `side` are rendered from the finished model, so 2D and 3D show exactly the
  same ship; `hero` is the three-quarter painting the model was made from. They live under
  `ui/img/startrader/ships/`.
- Liveries shift hue, saturation and value inside two paint zones found by colour (mask images); one rule serves
  2D and 3D. The default livery is the model as it is.
- Engine positions (from the model's rearmost parts) and hardpoints go into `manifest.json`, so the 2D blueprint
  and the 3D scene use the same points. Forward is +Z, up +Y, one unit = one metre.
- Things that need no exact views have no design sheet: four more station types (military fortress, research
  spindle, mining rig, farm domes), a derelict hulk, and the small props (cargo pod, three asteroids, mine,
  missile, navigation buoy, escape capsule). Each is one three-quarter painting turned into a VARCO model;
  `assets/startrader/build_extras.py` poses it (a VARCO model stands upright but may lie askew or face any
  way), scales it and renders its top picture for the 2D view. The props share `props.glb`.
- Which station model a dock gets is data in `manifest.json` (`stations`): a clan's dock, then the dock's economy
  (military, research and high-tech, mining and refinery, farming), then a dock on an asteroid, then the ring.

## 15. Audio

- **Music: Strudel.** The engine stays in a sandboxed iframe as in Synth Studio (opaque origin, CSP without network
  access). StarTrader gets its own Go route `/api/desktop/startrader/strudel` and its own small player script that
  loads the same vendor file `/js/vendor/strudel/strudel.js` (no copy). Protocol: `play` (pattern code),
  `volume`, `stop`; answers `ready`, `playing`, `sound` (blocked until a click), `error`. Synthesis only (built-in
  waveforms plus the player's own drum voices), no sample banks.
- **Adaptive score**: situations title, port (core, frontier, pirate), cruise, tension, combat, hyperspace, win,
  loss. Each situation is a parameterised pattern template; key, mode, tempo and motif come from the galaxy seed and
  the owning faction's archetype, so every region sounds different. A change of situation evaluates new code in the
  running frame (the clock keeps going).
- **Effects**: own WebAudio synthesis in the page (lasers, plasma, missiles, explosions, shield hits, engine,
  docking clamps, jump drive, alarms, comm beeps, trade sounds). The context starts on the first click and is
  suspended while the window is inactive. Music and effects have separate volume settings; mute is stored.

## 16. Architecture

Folder game like Runenpfad: `ui/js/desktop/apps/startrader/*.js`, one namespace `window.StarTrader`, every file
below 1 100 lines, DOM-free core modules loadable in Node tests.

- **Core (DOM-free)**: rng, names, data-goods, data-hulls, data-equipment, data-species, galaxy, factions,
  diplomacy, economy, events, npc, missions, law, player, dialogue (engine and data), sim (world, ships, weapons),
  ai, traffic, save, world (clock and orchestration).
- **Presentation**: app (entry, state machine, lifecycle), art (atlas loader), portraits, planet-art, ship-art
  (livery tinting of sprites), screens (title, newgame, hub, market, shipyard, outfitter, cantina, admin, map,
  status, news, comm, pause, endings), map-view (canvas), hud, input, view2d (tactical canvas), view3d (scene, sky,
  planets, ships, fx, post, cameras, hyperspace), sfx, music (host side), music-tracks (pattern templates).
- **Server**: `internal/server/startrader_strudel.go` (route) and its tests; the builtin app row in
  `internal/desktop/types.go`.
- The exact module list, load order, public functions and data shapes are fixed in the contract
  (`plans/2026-11-28-startrader-contract.md`).

## 17. Persistence

`localStorage`, keys `aurago.desktop.startrader.settings.v1`, `.saves.v1` (slot index) and `.save.<slot>.v1`
(slots `auto`, `1`, `2`, `3`). A save holds the seed, the stardate, the player (ship, livery, equipment, cargo,
credits, reputation, legal state, ranks, statistics, log), the location, visited systems and remembered market
snapshots (capped), touched markets, the diplomacy state of visited galaxies, missions and recent news. Target
size below 300 KB. Autosave on docking and on launch. Versioned with migration.

## 18. Texts

All texts in 16 locales under the key prefix `startrader.` (section `startrader`), including every template for
generated dialogue, news, missions and log entries. Names of places, people and factions are generated from
syllable tables and are not translated.

## 19. Tests

Node suites `scripts/test-startrader-*.mjs` for the core (determinism, connectivity, economy and diplomacy
invariants, simulation and AI scenarios, law, missions, save round trip, key coverage), an asset check
(`scripts/test-startrader-assets.mjs`: manifest hashes, budgets, sprites and masks per hull, hardpoints), Go tests
for registration, guards and the Strudel route, one gated browser smoke, and a dev harness
(`scripts/startrader-dev-server.mjs`, `StarTraderApp.debug`).

## 20. Budgets

Models at most 30 MiB (ship GLB at most 2 MiB and 30 000 triangles), ship pictures at most 5 MiB, generated
images at most 26 MiB, whole game below 58 MiB. Models and images load lazily, only when a screen needs them.

## 21. Not in the first delivery

Fleets and hired wingmen, asteroid mining, crew management, planetary landings in 3D, multiplayer, server-side
saves, voice.
