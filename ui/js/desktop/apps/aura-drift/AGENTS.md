# Aura Drift

## Purpose

3D arcade racing with a 2D fallback, deterministic vehicle physics, career, tricks, weapons and recorded sound.

## Ownership

- Files in `ui/js/desktop/apps/`: `aura-drift*.js`. Styles in `ui/css/`: `desktop-app-aura-drift.css`.
- Related guides: `assets/aura-drift/AGENTS.md`, `ui/3d/aura-drift/pets/AGENTS.md`, `ui/3d/aura-drift/landmarks-v1/AGENTS.md`, `internal/desktop/AGENTS.md`.

## Local Contracts

- `aura-drift-*.js` implements Aura Drift, a first-party offline Virtual Desktop racer:
  a three.js 3D view (default) with a Canvas 2D fallback. The `aura-drift` entry in
  `js/desktop/core/module-loader.js` loads `vendor/aura-drift/three-runtime.js` (three.js
  0.188.0 IIFE) first, then the app modules in the load order of `module-loader.js` (that list is
  the authority; it includes the career, surface, foliage and city modules), and last `aura-drift.js`, which exposes
  `window.AuraDriftApp = { render, dispose, stats }`. Shared state lives on
  `window.AuraDriftCore` (`CARS` 8, `DRIVERS` 8, `WEAPONS` 27, `TRICKS` 16, `MODES` 7,
  `QUALITY` tiers, `CAMERA_MODES` chase, high, drone, bumper, `CAR_VIEW` body heights).
  To stay below the 1100-line JS budget, `aura-drift-spider-ai.js` owns the spider loop planner
  (`AD.SPIDER_SIM`), `aura-drift-weapon-meshes.js` builds 3D weapon/hazard meshes,
  `aura-drift-fx-resources.js` owns `CAR_GEO`, `FEATHER_SETS`, `stepParticles` and `createSkidRibbon`,
  `aura-drift-shell-support.js` owns the stale-loader guard (`AD.shellMissingModules`), the no-op
  post pass, the menu labels and the daily seed, and `aura-drift-cars.js` owns `AD.drawWeapons2D`.
- `aura-drift-envmap.js` owns the sky shader and the PMREM environment (`AD.skyMaterial`, `AD.buildEnvMap`).
- `aura-drift-pictures.js` owns the painted picture pack (`ui/3d/aura-drift/pictures-v1`: driver
  portraits calm and angry, the marshal, the weapon icon sheet and the brand mascot sheet): it loads once
  on first use, scales every picture once per device pixel size, draws a neutral stand-in until then
  (`AD.drawPortrait`, `AD.drawWeaponGlyph`) and hands the DOM self-repainting canvases
  (`AD.driverBadgeNode`, `AD.weaponIconNode`). Users hold it with `AD.acquirePictures` and
  `AD.releasePictures` (the HUD, the last release calls `AD.disposePictures`). Guard:
  `scripts/test-aura-drift-pictures.mjs`.
- Roadside boards: `aura-drift-look.js` (second block, `AD.boards`) paints the sponsor boards (1280x448)
  and the comic sign atlas (2048x1024); `aura-drift-props.js` mounts them and repaints when
  `AD.boards.ready()` settles. The board painters live in `aura-drift-look.js`, not in props.
- `aura-drift-garage.js` owns the garage showcase (`AD.createGarage`), used by the 3D renderer.
- `aura-drift-paint.js`: car paint material: lacquer, flakes and sliding roadside reflections (`AD.paintReady`, stub).
- `aura-drift-pickups.js` owns the 3D drawing of item boxes, surprise gifts, their pickup burst and both boost
  pads (`AD.createPickups`, instanced, one material per part; the low tier drops the inner glass, motes and light
  quads). The simulation keeps positions, radius and respawn. Blends must leave the target alpha alone (wet road
  mirror). Pure part `AD.pickupMath`, guard `scripts/test-aura-drift-pickups.mjs`.
- `aura-drift-wet.js`: wet road: puddles, ripples and neon reflections (`AD.wetReady`, stub).
- `aura-drift-flames.js` (`AD.createFlames`, fixed pools, one draw call each): exhaust shells, shock discs,
  road pools and, on high and ultra, tail-lamp trails while boosting. Called by `aura-drift-fx.js`.
- `aura-drift-ambient.js` (`AD.createAmbient`, `gl()` quality): birds, motes, drones (metro), tumbleweeds,
  light shafts, harbour and metro searchlights, placed once from the seed and animated on the GPU. It is built
  once with the full amount; a tier change only sets draw counts (a rebuild cost 250 ms mid-race). Clouds
  and gusts are not here: they are `AD.atmos` in `aura-drift-sky.js`. Ground light at night is in
  `aura-drift-terrain.js` (`LAND_GLOW`). Not in `AD.sceneReady` (no `ready` promise).
- `aura-drift-heroes.js` (`AD.createHeroes`, `AD.heroBudget`, `AD.HERO_PACK`): eight textured hero props in
  corner groups, pack `ui/3d/aura-drift/heroes-v1`. Two levels per model, instanced, near and far instances
  with a fade. Its `ready` promise is part of `render3d.sceneReady()`.
- `aura-drift-fx-weapons.js` (`AD.createWeaponFx`, `AD.carRim`): frost decals and ice shards, oil film, the
  disco cones, spots and mirror ball (the sky only tints the hemisphere light for disco), popcorn, stun arcs
  over a stunned car and the overdrive rim. Presentation only, fixed pools.
- `aura-drift-pickups.js` (`AD.createPickups`, `AD.pickupMath`): item boxes, gifts, the burst shards and
  boost pads (super-turbo lightning plate). Draws the `fs.crates` and `fs.pads` of the simulation; never
  writes them. Low tier: one opaque box, no shell, no glow, no pad spill. Shadows for boxes and gifts only
  on `gl.casters === 2`. `AD.pickupMath` is also used by `aura-drift-zombie-view.js` (the road work
  barrier stand-in of the zombie is built from its rounded solids). No `ready` flag, no test of its own.
- `aura-drift-celebrate.js`: finish fireworks, confetti and podium light (`AD.celebrateReady`, stub).
- `aura-drift-space.js` (`AD.createAudioSpace`, `AD.AUDIO_SPACES`): the stage between the sound sources and the
  master. One input per kind (engine, sfx, amb, world, music, ui, hit, send). `SPACES` holds the reverb per
  biome and the `trim` in dB that brings a normal race to about -16 LUFS; `covered` is the short dense
  space under a bridge deck. Engines get a 4.8 kHz presence dip of -4.5 dB; music ducks by up to -5.5 dB
  while racing. Pass-by air of the roadside objects walks `AD.passPoints`.
- Career: `aura-drift-career.js` holds the pure rules (24 events, stars per goal, chapter gates,
  ranks, storage key `aurago.desktop.aura-drift.career.v1`); `aura-drift-ui-career.js` draws the
  chapter map, event card and podium. Guard: `scripts/test-aura-drift-career.mjs`.
- Surfaces and scenery: `aura-drift-surfaces.js` (`AD.surfaces`, stand-ins until the WebP arrives),
  `aura-drift-foliage.js` (card trees, treeline), `aura-drift-city.js` (Big City towers and street).
  Guards: `scripts/test-aura-drift-surfaces.mjs`, `scripts/test-aura-drift-foliage.mjs`.
- Aura Drift budgets (the validators are the authority): each car GLB at most 1.75 MiB and 36 000 triangles,
  car pack 14 MiB (`cars-v2`); `v1` kit 18 MiB; hero pack 5 MiB (`heroes-v1`, validator in
  `scripts/test-aura-drift-heroes.mjs`); picture pack 2 MiB (`pictures-v1`); songs 12.5 MiB in all (ten
  songs at 102 kbps), sfx 7 MiB, engines 2.5 MiB, manifest 192 KiB (`build-aura-drift-audio.mjs`).
- Must not break in Aura Drift:
  - The one text sprite rule: every HUD label is a cached sprite painted on a CPU canvas
    (`{ willReadFrequently: true }`, the `CPU` constant of `aura-drift-hud-widgets.js`). On an accelerated
    canvas Chrome sometimes draws the letters of a label that is new in this frame before the glyph atlas
    holds them, and the broken letters then stay in the cache. Never paint HUD text on a GPU canvas.
  - `AD.atmos` (`aura-drift-sky.js`) owns the shared clock and noise (`uAtT`, `uAtNoise`, `uAtCloud`) and the
    gust function (`gustGlsl`). Grass, trees, road shadows and ambient layers take these uniforms; a second
    clock would make the grass and the trees gust out of step.
  - `render3d.sceneReady()` waits for the parts of the scene: flora pack, heroes, pet decor, landmarks,
    spider, zombie, terrain, road, biome, surfaces and the shader compile. A new part that is first drawn
    in the opening race frames must join that list, or the intro swing stutters.
  - Pickups and the other effect layers read `race.features` and never write it (presentation only).
- Simulation: fixed 120 Hz via `AD.createScheduler` with a five-substep clamp. Only the seeded
  PRNG (`race.rng`, features rng) drives `AD.stepRace`, so input tapes replay identically at
  30, 60 and 144 render FPS. Presentation never writes simulation state; the ghost runs with
  `race.muteEvents` so it makes no sound or events. Physics, tricks and style never read the
  clock or `Math.random`.
- Steering contract: the chase camera rotates with the car heading, so holding right moves the
  car right on screen in every mode. The 2D fallback rotates the world (`AD.screenRotation`).
  The earlier fault was a fixed north-up camera, not the physics. Guard:
  `scripts/test-aura-drift-camera.mjs` and `TestDesktopAuraDriftSteeringBrowser`.
- A rival at the camera or between camera and player is taken away fully and quickly (`AD.carCamFade`, measured to
  its body, with hysteresis in the actors). Do not leave a trace: even 4 % keeps its lamps and contact shade.
- In GLSL never give `pow` a base that can be negative or rounds below zero: square by multiplying, clamp a dot first.
- Control feel (Andi's play-test): short corrections must be restrained, while a held key may
  wind on the full wheel lock. `readInput` tracks uncurved `rawSteer` (`AD.digitalSteer`)
  separately from `AD.steerCurve` (progressive, `AD.STEER_LINEAR` = 0.60, odd/clamped, ±1 still
  full scale) so holding a key reaches ±1 without feeding back into a ~0.64 cap; reset `rawSteer`
  on race start, menu, pause and focus loss. The AI writes its controller output straight into
  `stepVehicle`, so it shares the solver but not the keyboard ramp. `aura-drift-physics.js` owns
  the wider lock (`MAX_STEER` 0.58 rad), clamps longitudinal load transfer to ±0.15 g so
  throttle/boost keep front steering bite (`muFront` gently blended with `steerK`), and keeps
  `SPEED_TAPER` at 0.018 (a changed taper breaks the drift medal calibration); `cos(delta)` keeps
  full-lock cornering from getting stronger. `AD.SURFACES` keeps off-asphalt loose grip above 0.45
  and `aura-drift-core.js` floors weaker cars' handling stats while boosting pad/nitro/drift
  thrust. `stepActor`/`outroStep` sample the track after `stepVehicle`/`stepAir` moves the car
  and `AD.resolveWall` applies identical impact-scaled deceleration (`WALL_KEEP_BASE`..`WALL_KEEP_MIN`)
  and continuous scrape drag (`WALL_SCRAPE_RATE`) for player, AI and ghost. Bump `AD.GHOST_HANDLING`
  (`7` after post-step wall resolution and impact-scaled barrier slowdown) with every handling,
  booster or elevation/physics change: older tapes cannot replay. Guards: the tap, ratio,
  wheel-lock, full-throttle cornering, nitro punch, one-g and wall-parity checks in
  `scripts/test-aura-drift-physics.mjs`, plus the camera and browser direction checks above.
- Time-trial delta: `aura-drift-hud.js` shows the live gap in seconds against a reference lap
  under the sector boxes (green ahead, red behind, centre-zero bar). The reference is the
  running ghost when one is on track, otherwise the player's fastest completed lap of the race.
  Both traces are lap-relative, sampled once per HUD render and never written back, so the
  delta is presentation only. Each side is measured from its own line crossing (`traceTimeAt`
  at position 0), which cancels the standing start of lap one. The signed distance
  `car.progress` starts at `s - L` on the grid and counts `car.lap * L + s` after
  the first crossing. Use it for standings and elimination, never wrap a lead at
  half a lap. The HUD leaves time gaps open until both cars cross the line and
  the trailing car moves. Verify `scripts/test-aura-drift-hud.mjs` and
  `scripts/test-aura-drift-modes.mjs`.
  A lap becomes the reference only when it has samples and beats the stored time, so a starved
  frame cannot replace a good reference. `tally.topSpeed` (m/s, the deterministic maximum of
  `v.vx` in `stepActor`) feeds the `aura_drift.result.top_speed` results row, and the empty
  weapon slot draws a dim crate plate instead of a dashed placeholder. `aura_drift.hud.delta`
  and `aura_drift.result.top_speed` are required in all sixteen locales.
- Weapons (`aura-drift-weapons.js`, `aura-drift-projectiles.js`, `aura-drift-weapon-meshes.js`): forward projectiles (`rocket`,
  `mg`, `ducks`, `harpoon`, `shrink_bolt`) inherit shooter-relative forward speed so they overtake full-speed
  racers; `emp_charge` and `rail_charge`/`rail_aim` track the live shooter during charge; `air_horn`
  and `glove` shove rivals ahead laterally instead of boosting them forward; `hit`-source launches
  land with `wobble`/`crash` and never award perfect-landing bursts, nitro or tricks; `aura-drift-actors.js` `POOLS`
  includes `'bubblegum', 'stink', 'stinkShot', 'sticky', 'banana', 'trampoline', 'anvil', 'anvilShadow', 'shrinkBolt'`
  so all 3D weapon meshes recycle cleanly. Four slapstick gadgets join the mean three (`stink_bomb`,
  `nitro_thief`, `sticky_bomb`): `banana` (2 slippery peels dropped behind, 0.15 s arm, owner safe 1 s, spins rivals),
  `trampoline` (3-use spring pad dropped behind: bounces rivals into `hit`-source air, launches owner safely via `ramp`),
  `anvil` (`anvil_shadow` bullseye tracked until T-0.40 s, 0.95 s drop, flattens exposed cars under it with `v.squashed` for 1.6 s)
  and `shrink_ray` (homing `shrink_bolt` setting `v.shrunk` for 4.5 s: smaller car rig, reduced steer/top drive and `0.45x` collision mass
  in `resolveCarPair`). `AD.lockTarget` provides read-only live targeting for the HUD lock reticle; `AD.applyHit` tracks a 10 s
  `hitStreak` (x2+ emits `hit_streak` with `160 * streak` style points) and `updateProgress` awards `clean_lap` (+300 style points
  outside `drift_attack`) when a lap finishes with zero wall contacts. AI marshaling (`ai.pinnedTime > 2.6`) clears wall-pinned
  cars promptly. Guard: `scripts/test-aura-drift-weapons.mjs` and `scripts/test-aura-drift-balance.mjs`.
- Polish HUD, controls & garage: hold `Q` or `B` for `lookBack` rear-view camera (3D pose flipped 180° with `pose.lookBack`, 2D view
  keeps north/reverse transform clean); live HUD renders `AD.lockTarget` reticle, `HIT!` crosshair flash, transient 2.6 s weapon hint pill,
  `MINI`/`FLAT`/`REAR VIEW` status pills, and incoming `anvil_shadow`/`shrink_bolt` threat arrows (`aura-drift-hud.js`, `aura-drift-hud-fx.js`).
  Garage showcase (`render3d.orbitShowcase`, `honkShowcase`) supports pointer drag-to-orbit and click-to-honk; the Controls tab includes a
  27-weapon Arsenal reference grid (`aura-drift-ui.js`). Audio adds 11 SFX groups (ElevenLabs recordings; `weapon.banana_drop`, `weapon.banana_slip`,
  `weapon.trampoline_drop`, `weapon.trampoline_boing`, `weapon.anvil_drop`, `weapon.anvil_clang`, `weapon.shrink_fire`, `weapon.shrink_hit`,
  `sting.hit_confirm`, `sting.clean_lap`, `sting.hit_streak`). The pack now lists 272 files in
  `audio/manifest.json`; that round's `earshot` `measure`/`describe` check reported true peaks of
  -0.7 to -1.5 dBTP and 0 clipped samples.
- Hills and crest jumps: `aura-drift-track.js` supports $C^2$ `hills` (`z`, `slope`, `curveZ`
  on samples and `AD.evalHills` / `AD.roadProfileAt` / `AD.roadHeight`) on `alpenpass`,
  `wuesten-canyon`, `wald-rallye`, `gletscherpass`, `industrie-ring` and hilly `dailyTrack`
  routes, keeping start/finish zones and `neon-hafen` / `salzsee` / `metropolis` flat.
  `v.z` remains height clearance above `v.roadZ`; `stepAir` integrates world altitude across
  moving road elevation and `AD.updateVehicleTricks` launches fast cars (`source: 'hill'`)
  when convex crest curvature exceeds gravity while rolling onto a downhill drop.
  `aura-drift-terrain.js` (`field.info().roadZ` + `AD.terrainHeight`) elevates corridors
  to `roadZ + base` and blends embankments smoothly into biome terrain. `aura-drift-road.js`,
  `actors`, `carlight`, `fx`, `camera`, `props`, and `render` share `(v.roadZ || 0) + v.z`
  world elevation. Guards: `test-aura-drift-tracks.mjs`, `test-aura-drift-world.mjs`,
  `test-aura-drift-tricks.mjs`.
- Handling contract: the tyres bite harder than the surface grip alone (`AD.ARCADE_GRIP`), because
  the limit in a fast corner is the friction and not the steering angle - a bigger lock only makes
  the car turn wider. The solver then delivers the lateral force the pace model assumes
  (`CORNER_G` in the AI), so the rivals hold the line they aim for. The handbrake is the
  counterweight (`AD.ARCADE_HANDBRAKE_GRIP`, the rear friction while the lever is pulled): the
  allowance reaches the rear axle too, and a rear that never lets go costs the drift mode its
  score. Guard: `scripts/test-aura-drift-physics.mjs` (more than one g on dry asphalt, and a
  slide that only passes the drift threshold with the lever) and
  `scripts/test-aura-drift-balance.mjs` (the drift economy against the medal table).
- 3D: `aura-drift-render3d.js` owns the renderer and requires WebGL2. On `auto`, a software GL
  renderer (SwiftShader, llvmpipe, software) returns to the 2D view; an explicit tier still
  accepts it. `webglcontextlost` switches the window to 2D. Models are the 12 GLBs in
  `ui/3d/aura-drift/v1` (generated by `assets/aura-drift`, manifest-pinned) and the car pack
  `ui/3d/aura-drift/cars-v2` (8 GLBs, not MIT); no external URL.
  Each car embeds one WebP base colour: alpha 0.5 untinted / 1 livery paint.
  `carPaint` ignores atlas alpha for opacity, preserves the mask through quality changes and
  composes it with rim shading; shared textures are disposed only by the asset owner.
  Wheel nodes may scale front/rear radius and width independently; `createCarRig` includes local
  Y scale in the rolling radius and `carWheelInst` retains the complete node matrix.
  Tall cars raise the chase camera from `AD.CAR_VIEW` heights.
  Opaque glazing writes depth; transparent glazing and cloaked cars do not. Returning from
  cloak restores opaque depth handling.
- Mascots: `aura-drift-pet-decor.js` places six stationary skinned pets per track
  from nine reviewed models, with two biome-specific species. Three curated
  clips per species provide idle, greeting and suitable cheering gestures; root
  translation stays anchored. Reserve whole-body clearance from roads, furniture
  and scaled scatter. Show/animate at most one on Low, two otherwise, within 105 m;
  pause, reduced motion, late loads and shared-resource disposal stay guarded.
  Loading/model failure omits only mascots. Models reuse `3d/pets/`; motion and
  source rights belong to `../../../../3d/aura-drift/pets/AGENTS.md`. Verify
  `node scripts/test-aura-drift-pets.mjs` and `TestDesktopAuraDriftPetDecorBrowser`.
- Landmarks and giant spider: `aura-drift-landmarks.js` owns the biome-to-landmark table
  (`AD.LANDMARKS`), the pure `AD.landmarkPlacements(track)` (one landmark at the end of the longest
  straight, a second on tracks of 2600 m or more; glacier and metro get none) and `AD.createLandmarks`,
  which loads `/3d/aura-drift/landmarks-v1/` through `AD.assets` and omits a model that fails.
  Placements keep clear of the road, furniture and pet decor, and the harbour serpent stands in the water.
  `aura-drift-spider.js` (`AD.createSpider`) renders `race.features.spiders` with the `walk`, `idle` and
  `rear` clips and a procedural stand-in until the GLB is ready or when it fails. The simulation
  (`AD.spiderSpot`, the loop pose — a pure function of race time: along one road half, U-turn, back on
  the other half — the approach warning and `spiderAmbience` `90` m proximity `spider_ambient`
  stepped by the trigger car, and `spiderStep` / `spiderLegs` / `spiderWebStep` in
  `aura-drift-features.js`) owns position, warning, web tethering and collision. The renderer only
  follows it. The eight feet (`AD.spiderFeet`, `AD.SPIDER_LEGS`) are solid: a foot column sets a
  car down beside it and stops it without damage, disable or hit event (player, opponents and ghost
  alike), a foot lifted 1.6 m or more, a car 3.2 m up and a cloaked car pass, and after a body hit
  the spider rears for 2 s with its two front leg pairs up so a car fits under them. Passing slow
  (`1.5 <= v.vx < 26` m/s within `32` m) triggers `AD.SPIDER_WEB` (`spiderWebStep` emits
  `spider_web`, cuts `v.vx` by `0.72x` and applies `1.25/s` exponential drag, `0.80x` for heavy
  cars, while `v.webbed` stays tracked in `AD.vehicleState` until strain/throttle/nitro/44 m/`3.4` s
  or shield/cloak/jump emits `spider_web_snap`; both 3D `aura-drift-fx.js` and 2D
  `aura-drift-render.js` draw the taut silk thread, and `aura-drift-hud.js` shows the `Webbed` bar
  and popups). Ghost physics stay identical without emitting events. `AD.spiderApproach` plans the way past like a driver (candidate speeds `SPIDER_CAPS`,
  strip between the leg reach and the far wall, grip-limited lateral hold, `SPIDER_HALT` short of the loop when
  no way through is clear, never an overtake inside it); `AD.aiOverrates` lets a driver over-estimate the
  spider (12 % of the laps, 30 % for a weak one), and `AD.aiInput` fires nitro when `v.webbed > 0`. Models, licence and budgets belong to
  `../../../../../assets/aura-drift/landmarks/AGENTS.md` and `../../../../3d/aura-drift/landmarks-v1/AGENTS.md`.
  Verify `node scripts/test-aura-drift-landmarks.mjs` and `TestDesktopAuraDriftLandmarksBrowser`.
- Zombie hazard: `aura-drift-zombie.js` owns the simulation: `AD.zombieSpot` (the spot on a straight),
  the pure `AD.zombieSchedulePose` (seeded gaits, pauses and turns on one road half, a function of race
  time), `AD.createZombie` and `AD.stepZombie` (flight, lying, get-up and the return to the schedule),
  the collision `AD.zombieHit` (fling and brake; the ghost gets the same physics without events),
  the groans `AD.zombieAmbience` and the AI nudge `AD.zombieLaneBias`. `createFeatures` places it
  (`rules.zombie`). `aura-drift-zombie-view.js` (`AD.createZombieView`) renders
  `race.features.zombies[0]` with the Zombert model and the seven clips from
  `/3d/aura-drift/zombie/zombert.json`, with a procedural stand-in until both load or when they fail.
  Model and clip contract: `../../../../3d/aura-drift/zombie/AGENTS.md`. Verify
  `node scripts/test-aura-drift-zombie.mjs` and `TestDesktopAuraDriftZombieBrowser`.
- Rigged animals: `aura-drift-animals.js` owns `AD.createAnimalRig(T, kind, seed)` and the pure
  `AD.animalClipRate(speed, clipSpeed)`. A template of the optional pack `/3d/aura-drift/animals-v1/`
  (`cow`, `sheep`, `llama`, `penguin`, `crab`; one skinned GLB each with the clips `idle`, `walk`,
  `trot`, `flail`) becomes an actor shaped like the node models of `animals.glb` (group > tumble >
  model) with its own skeleton clone and mixer. `AD.assets.animalRig(kind)` owns the templates and
  releases them in `disposeAll`; without the pack, or when a model fails, `aura-drift-actors.js`
  keeps the node models, and a stage built before the pack arrived is rebuilt when
  `AD.assets.stats().rigged` changes. Modes `idle|walk|trot|fly` cross-fade to the matching clip;
  the gait rate follows the ground speed measured from the animal's position
  (`timeScale = v / clip.speed`, 0.6 to 2.4, smoothed), `fly` plays `flail` at rate 1, and `dt = 0`
  holds the mixer. The cow projectile and its trot-off are rigged as well; the roadside shows keep
  the node models. Models, clips and provenance belong to
  `../../../../../assets/aura-drift/animals/AGENTS.md` and `../../../../3d/aura-drift/animals-v1/AGENTS.md`.
  Verify `node scripts/test-aura-drift-animals.mjs` and `TestDesktopAuraDriftAnimalsBrowser`.
- Audio: `aura-drift-audio-bank.js` plays the Ogg pack under `ui/3d/aura-drift/audio`
  (priority loading, sfx variants, four-layer engines per car, one generated song per biome) and
  falls back to the live Web Audio synthesis in `aura-drift-engine.js` and `aura-drift-music.js` when a
  sample is missing or fails. Requested music loads before bulk effect preloads;
  the manifest still accepts aligned stems. Every file is an ElevenLabs recording except nine CC0 groups;
  the songs are ElevenLabs loops (`assets/aura-drift/audio/elevenlabs-songs.json`, the file the build reads).
  `aura-drift-music.js` `TEMPI` is the fallback tempo of the live synth and equals the song BPMs.
  Default music trim is 0.9 (score bus 0.54); engine beds are menu 0, results 0.24, race 0.8.
  Preserve saved music trims, master volume 0.65 and the voice commentary levels and ducking.
  Nine sfx groups are
  hash-pinned CC0 recordings declared in `assets/aura-drift/audio/sources.json` (8 sources, 9 overrides)
  and credited in the pack's `LICENSE.txt`. Adding a group means adding a seeded recipe under
  `scripts/aura-drift-synth/`, rebuilding the pack with `build-aura-drift-audio.mjs --write`,
  adding `spider.leg`, `spider.ambient`, `spider.web_shoot` and `spider.web_snap` from
  `scripts/aura-drift-synth/sfx-world.mjs` raises `AD.AUDIO_GROUPS` and `test-aura-drift-audio.mjs`
  together alongside `CORE_GROUPS`, `AD.GROUP_GAIN_DB` (`spider.hit` boosted `-1.5` dB plus
  `impact.heavy` layer on player impact, `spider_cross` falling back to `sp || CENTER`),
  `AD.SYNTH_FALLBACK`, `AD.SYNTH_LOOPS` and the event switch. Player engines also feed the biome `reverbSend` with car-specific `DRIVETRAIN` profiles,
  boost sub+noise afterburner and upshift throttle cuts; `aura-drift-audio.js` caches biome-tailored
  stereo convolver IRs (iterating `data.length` so 64-sample mock buffers stay safe) and drives
  airborne wind rush, `v.planing` hydro spray, stereo kerb rumbles and drift-charge harmonic hum;
  `aura-drift-music.js` keeps its node set within `{Gain, BiquadFilter, Oscillator, BufferSource}`
  so `scripts/test-aura-drift-audio.mjs` passes. `aura-drift-banter.js` covers `marshal.1..30`
  (`1..16` with 8 wordings, `17..30` with 6 wordings) and `banter.<driver>.{...,spider,zombie}`
  (102 lines / 644 English wordings rebuilt via `scripts/build-aura-drift-woof-lines.mjs`) including
  spider/zombie/weather/bonus/mean-weapon triggers and consecutive solo-mode marshal remarks.
- Conditions: `aura-drift-conditions.js` turns the seeded weather schedule into a live state
  (`blend` crossfade, `gust`, `wetness`, `visibility`, `grip`) and queues `events` (`lightning`,
  `gust`) that `aura-drift-race.js` re-emits for the presentation. Every value is closed-form in
  simulation time, so nothing reads the clock or the render rate; the contract is
  `scripts/test-aura-drift-weather.mjs`. Wetness keeps its grip penalty after the sky clears
  on purpose (wet roads linger), and grip never exceeds the dry base.
- `track.puddles` owns the oriented footprints. Both renderers and `AD.drivingSurface` use
  them for permanent pools and depressions that fill with rain. Wet braking, speed-dependent
  aquaplaning and the signed, decaying rear-tyre oil response run on fixed vehicle ticks.
  Include tyre state in replay hashes and clear it when airborne or rescued.
- Near passes sample each pair before collision resolution and pay on clean separation. The HUD
  reads the slingshot thresholds from `AD.TRICKS.slingshot`; reduced motion keeps its charge
  gauge and skips the wind streaks. Verify with `TestDesktopAuraDriftSlingshotBrowser`.
- `AD.digitalSteer` eases keyboard and touch input on the fixed simulation step. Boost pads
  give a forward impulse and timed thrust on activation. Time-trial records retain the historical
  time and car separately from the fastest complete tape and car for `AD.GHOST_HANDLING`.
- `AD.roadsideScenes` builds three reserved verge sites per track. The third hosts a three-act
  parade or juggling routine selected by biome and completed races modulo three. Both views use the same cast
  and race clock. Reduced motion freezes their poses. Only completed races advance the local
  finish count. Read-only windows keep that progress in memory. Verify the switch on a later
  visit in `TestDesktopAuraDriftRoadsideBrowser`. A nearby horn timestamps the cast for a
  staggered salute on the race clock. Both renderers use `AD.roadsidePose` for the response.
- Before draining race events, `AD.watchRoadside` updates nearby cast and grandstands from
  the player's approach, scored slide and local contact or near-miss events. Keep cues on the
  presentation objects. Both views use the race clock and skip reactions for reduced motion.
  Verify the driving sequence in `TestDesktopAuraDriftTracksideReactionsBrowser`.
- `AD.vergePlants` and `AD.vergeTriangles` own the seeded grass, flowers and seed heads for
  both views. Bake them into Canvas tiles and terrain chunks. Anchor 3D roots to the actual
  triangle for the current detail level so plants sit on sloping ground.
- Gold lightning plates select a sustained inside bend from spline curvature and leave the
  outside lane open. Gift parcels use alternate crate rows in unrestricted weapon modes.
  Their seeded instant bonuses preserve held ammunition. Both views share the plate and parcel
  artwork and the seeded verge triangles baked into terrain tiles. Keep grass and scrub clear
  of roads, marshals and mascots. Verify the pickups in `TestDesktopAuraDriftExtrasBrowser`.
- Polish: `aura-drift-fx.js` owns a quiet camera-relative biome mote layer (one `MOTES` profile
  per biome, scaled by the particle tier, disabled by `fx.setReducedMotion` from `render3d.js`)
  and one-shot feedback for near misses, style banks, sectors, cloak changes, bomb ticks and the
  weather events (a strike adds a ground ring, a gust a broad mote-and-leaf wave plus a ground
  ring, a shift a puff). The mote and
  rain layers lean with `conditions.state.gust`, wet roads throw headlamp-lit spray, spawn
  short-lived ripple rings only where `AD.sampleTrack` finds tarmac, and hard braking above 30
  units leaves glowing brake dust at the rear wheels.
  `aura-drift-fx-resources.js` loads before FX and owns the atlas builder, frame IDs and
  shader definitions. `AD.createFxResources` returns a new atlas per FX instance;
  `createFx` retains texture/material disposal. Missing resources safely omit optional
  FX, as when an older loader omits the FX module itself.
  Both renderers use `AD.createSurfacePrints` for the player's exhaust light and up to four
  tyre wakes. Sample water at the rear axle, leave crests at contact and age them on the race
  clock. Reduced motion clears the prints. Verify with `TestDesktopAuraDriftSurfaceEffectsBrowser`.
  The drift aura is its own presentation layer (`auraEmit`/`stepAura`, mesh `fx-aura-ground`):
  it reads only `driftLevel`, `overdrive`, `slip` and `driftCharge`, tints teal
  while charging and uses the drift-level palettes otherwise, and follows the yaw rate with its
  radius. Its ambient layers are gated by reduced motion, so probe screenshots need the
  harness `?reduced=0` (headless browsers report `prefers-reduced-motion: reduce`).
  `aura-drift-sky.js` crossfades its GLSL weather, leans precipitation, whitens the dome with the
  `uFlash` uniform and lifts the hemisphere light on a strike.
  `AD.SCATTER` (`aura-drift-look.js`) and `AD.furnitureProps` (`aura-drift-props.js`) place the
  twelve polish and weather props; every new prop needs a manifest node, a validator entry and
  a placement rule, otherwise it is only dead weight in the GLB. `AD.scatterProps` can only
  reach the biome's own kit, so a prop in `shared.glb` must be placed as furniture.
  The near field beside the road belongs to the detailed flora pack (`aura-drift-flora-pack.js`).
  The cheap plant models of the biome kits are far scenery only: they live in `AD.BACKDROP`
  (`aura-drift-look.js`) with a `far` band, and that band is a distance to the whole loop
  (`AD.roadClearance`, `aura-drift-track.js`), not only to the stretch a prop was placed on. A
  track that passes twice therefore keeps a crude tree out of the near field of the other
  stretch. Guard: `node scripts/test-aura-drift-props.mjs`.
  The flora pack is budget bound and streams: the plant that does not fit the triangle budget
  any more marks the cut, and every plant fades in from that cut (`aura-drift-flora-pack.js`,
  `FADE_SOLID`). A plant that enters the budget is therefore invisible and dissolves in on the
  way to the car - it must never appear at full size out of nothing. The fade is an alpha hash on
  a copy of the material per plant, so the plant keeps the depth of the scene. Guard:
  `node scripts/test-aura-drift-flora-pack-runtime.mjs`.
- Race start: the intro swing must not stutter. The first picture of a new scene compiles the
  programs of its materials and uploads their textures (a second on a slow GPU), and the flora
  pack adds two more uploads. Paid in the first race frame, that work lands in the three-second
  swing and the swing becomes a slideshow. The scene is therefore drawn before the race starts
  (`render3d.warmScene(race, pose, reduced)`), the pack waits for its models
  (`render3d.sceneReady()`, deadline `WARM_DEADLINE_MS`) and puts its textures on the GPU
  (`floraPack.warmTextures(renderer)`) before the first plant stands there. The race waits behind
  the loading screen until that is done; the countdown starts with the swing, and a quit or a new
  start during the wait cancels it (`startToken`). Guard: the swing frames must stay at the
  baseline frame time.
- Harbour ground: props stand on the ground the player sees. `AD.groundHeight`
  (`aura-drift-terrain.js`) reads the same distance field as the rendered terrain, so quay
  props, cranes, masts and signs sit on the quay, while boats and buoys float on the single
  water line `AD.HARBOUR_WATER_Y`. Land props need dry ground, water props need ground below
  the water. Guard: `scripts/test-aura-drift-world.mjs`.
- Prop height, grounding & environmental FX: `AD.propHeight` (`aura-drift-props.js`) is the single rule for where a prop
  stands, while `AD.propGroundOffset` (`aura-drift-props.js`) combined with `AD.terrainMeshHeight` and
  `AD.terrainSlopeAt` (`aura-drift-terrain.js`) filters steep slopes per prop class, separates hero
  structures, grades a level Start/Finish paddock terrace out to `e = 22 m`, computes exact `minY`
  plus harbour waterline draft (`WATER_DRAFT`) for boats/buoys without altering reviewed GLBs, and
  anchors every land footprint corner onto the lowest rendered terrain triangle (`sink <= 0`, never clamping upward).
  `aura-drift-terrain.js` uses padded smooth vertex normals, rotated macro-scale detail blending,
  biome-specific base roughness and procedural detail/bump maps (no per-triangle checkerboard noise
  or `flatShading`). `aura-drift-road.js` adds surface `bumpMap` micro-relief, `MeshPhysicalMaterial`
  reflective puddles (`transparent: true, depthWrite: false`), 3D beveled kerbs and instanced
  outer-corner apex chevrons outside the start straight. `aura-drift-props.js` sorts start-gantry
  lamps left-to-right matching HUD countdown indexing (`+1`) and scales sway amplitude with `gust`.
  `aura-drift-carlight.js` emits twin forward projector beams and rear wet-road brake-light bounce
  pools. `aura-drift-render3d.js` modulates sun/env lighting with weather & lightning flashes and
  feeds biome-specific PMREM reflections. `aura-drift-camera.js` and `aura-drift-hud.js` add corner
  banking, boost surge, landing dip and peripheral speed lines only when `!reduced`.
  `aura-drift-env-fx.js` (`AD.createEnvFx`) adds instanced ground contact shadows and biome optical
  highlights (volumetric sun shafts, circling sky birds, drifting valley mist, animated alpine
  cable-cars, harbour lighthouse searchlight, lantern cones/pools and water wakes, salt UFO tractor
  beam and geysers, industry power lines and plumes, glacier camp floodlights and spindrift, metro
  lamp light pools and sky beams) with `transparent: true, depthWrite: false` so Ultra GTAO skips
  them cleanly and skips mist/birds on `low`/reduced.
  Guard: `scripts/test-aura-drift-props.mjs` (every prop stands on its ground, Start/Finish grandstands sit
  level, and rendered footprints have zero ungrounded air gaps across all eight tracks).
- `AD.driftZonePaint` builds approach and scoring marks from the same zone boundaries used
  by style scoring. Batch its quads into the kerb mesh and cache its Canvas paths per track.
  The multiplier badge and rear-wheel sparks read `AD.earnedDriftZone`; reduced motion keeps
  the paint and badge. Verify with `test-aura-drift-tracks.mjs` and `TestDesktopAuraDriftZonePaintBrowser`.
- Road markings (curbs, dashed centre line, worn racing-line bands, checkered start/finish)
  are world-anchored: dash patterns scale with the camera zoom and never animate with frame
  time. Braking fades out at standstill; a held brake engages a bounded reverse, and steering
  is the same forward and in reverse. Nitro is deterministic: drifting refills it, boost
  spends it, and the AI only spends it on clean straights.
- Tracks are closed Catmull-Rom splines with a 64 m spatial grid and 320 m chunk canvases
  (2D) or chunk geometry (3D) capped per quality tier.
- AI pace matches the player: `AD.aiTerminalSpeed` solves the solver's own drive, drag and
  rolling force balance for each car, surface, active boost pad/overdrive and state, so rivals
  reach the same full-throttle speed as an identical player car. Corner speeds use `CORNER_G = 1.35`
  (matching `AD.ARCADE_GRIP`) over `track.curvature` (rad/m) at fixed metre distances, scaled by
  grip, handling, driver skill and deterministic pace/line rhythm (`phaseA..phaseC`). Smoothed
  steering response, relaxed barrier repulsion (`corridor > 0.62`), and post-wall-hit recovery
  (`wallJolt` easing throttle and suppressing nitro/handbrake briefly) keep opponents from driving
  like rails while preserving identical vehicle physics. A short pure-pursuit aim (`12 + 0.5 * speed`)
  replaces the speed-growing look-ahead that cut corners and scraped walls. The bounded,
  disclosed 6% catch-up, overtaking line, handbrake slides where grip allows, reverse recovery
  and deterministic marshal respawn are unchanged; `scripts/test-aura-drift-balance.mjs` pins
  the ceiling against the physics solver and the field against a full-throttle reference car.
  Drivers are imperfect on purpose: `AD.aiHubris` draws per driver and lap whether a corner is misjudged
  (about one lap in five, one in two for a weak driver, 1.4 to 1.7 times the braking envelope, never two
  corners on one lap), the wheel stays almost still past the turn-in point and the handbrake is not touched,
  so the car runs wide until the wall speaks; `hubrisPaid` ends the mistake for that lap and `wallJolt` lifts
  for a second. `AD.assignDriverForms` gives every race its form on its own rng stream (one weak driver with
  up to three rivals, one or two with four or more: 86 to 93 % skill), so the seeded grid, liveries and lanes
  never shift.
  `aura-drift-style.js` scores drift chains (multiplied up to x8, banked on exit), near misses
  and drift zones; `aura-drift-conditions.js` runs the seeded weather schedule, which changes
  grip for every driver equally.
- Modes live in `aura-drift-modes.js`: quick, cup and daily run a 45 s sweeper after the first
  finisher; elimination removes the last place at 45 s, then every 30 s; hot potato passes a
  bomb by contact (5 s start, 3 s gap, fuse 15 s shrinking to 10 s, 16 m blast). Drift Attack
  medals are 10 000, 22 000 and 40 000.
- Weapons and tricks are simulation state, with timers and counters only. Time trial refuses
  rescue (`T`) and weapons.
- One RAF per window, `isActive` gating, focus-loss pause with released input, reduced motion,
  read-only Desktop (no settings/best writes), keyboard focus and screen-reader affordances, and
  full disposal of listeners, RAF, AudioContext, WebGL resources, caches and observers. Visible
  strings use `aura_drift.*` plus `desktop.app_aura_drift` in all sixteen `ui/lang/desktop/*.json`
  files; English is the reference, and every value needs a non-empty translation with no U+FFFD.
- The track camera in `aura-drift-ui-cards.js` copies one 384×216 frame per race from the
  active renderer immediately after drawing. Keep the print in window memory through results.
  Its captions, horn guests and RNG belong to presentation. The game's reduced-motion setting
  and system preference suppress CSS motion for prints, menus and results. Verify
  `TestDesktopAuraDriftTrackPhotoBrowser` in 3D and the Canvas fallback.
- Radio wording history belongs to each game window and survives race restarts. Prefer unheard
  ready variants, then the least recently heard ready variant. Preserve the subtitle/voice index
  and the per-race speaker and event cooldowns. Verify `scripts/test-aura-drift-banter.mjs`.
- In the garage, `aura-drift-render3d.js` owns the pit wall, its floor reflection and the
  turntable. Dispose both canvas textures with the showcase. Keep the orbit clear at every
  angle, including with the temporary vehicle rig. Check the menu and the wheel review poses.
- While the track tab is open, the stage shows the selected track as a slowly panning picture with its map
  (`cards.createStagePhoto`); dragging and the horn belong to the other tabs. Keep pointer events on the stage.
- The race sky owns the horizon texture, projection and fog fade. Build it before the road.
  Mirrors and glossy road materials borrow those uniforms. Keep the distant conifer stands
  in the terrain tiles, clear of the entire loop, with roots on the rendered triangle.
  The six painted boxes follow `startGrid` and share the kerb mesh. Keep the count and go
  signal above the racing line and synchronised with the gantry lamps.
- `trackVisibility` batches static world-space road and terrain triangles by 64 m cells.
  Keep the union of the camera and active shadow volumes, including off-screen casters.
  Compact nearby pickup and obstacle instances without reordering simulation objects.
  Verify all five `TestDesktopAuraDriftQualityMatrixBrowser` cases and steering frames.
- A missing core must reach the reload panel before the shell reads any core property.
  Verify required and optional module failures with `TestDesktopAuraDriftStaleLoaderBrowser`.
- The post pipeline restores the render target, clear settings and scene override in `finally`; a failed normals pass also restores every renderable's visibility before fallback.
- The nitro/overdrive radial blur in `aura-drift-post.js` scales with the aspect-corrected distance from the
  focus point (`smoothstep(0.16, 0.72, r)`), so the car and the road ahead stay readable and the streak lives
  in the scenery at the sides. A plain linear ramp smeared the whole middle distance; keep the clear core when
  retuning it, and keep `calm` (reduced motion) at zero.
- The GTAO normals pass reuses the beauty pass's shadow maps; suppress shadow-map
  auto-update only during GTAO and restore it in `finally`, including render failures.
  Debug fast-forward advances the camera and result-delay clock on every simulation
  step even when rendering is skipped; RAF and debug batches share the result transition.
  GTAO tiers use 1024 m terrain tiles with unchanged near/far sample spacing;
  near-track classification uses the actual tile's half-diagonal.
- In `BEAM_FS`, keep the length coordinate and absolute distance from the beam axis
  in [0,1] before computing falloff. Ultra's MSAA can interpolate past the flame tip
  and sides. Negative bases in `pow` can spread NaNs through HDR bloom and black out
  the scene. `TestDesktopAuraDriftBeamShaderBoundsBrowser` probes the center and edges
  of all four beam styles. Hold Space past the pilot flame when checking the Toast Torch.
  `TestDesktopAuraDriftSteeringFrameBrowser` checks visible left/right drifts on High and Ultra.
- The frame buffer is the contract that keeps the screen alive: a tier change and a
  resize both reallocate the WebGL drawing buffer, and the browser composites
  whatever the buffer holds. The quality governor therefore changes the tier
  *before* the render of that frame, a resize repaints the view at once (the resize
  observer runs after the animation frame), and the renderer only reallocates the
  buffer when the size really changed. The canvases are sized by the stylesheet
  (absolute, inset 0, width/height 100% so replaced `<canvas>` elements do not size
  to their `dpr`-scaled backing store on HiDPI displays): never write an inline pixel
  size on them, it makes the window content overflow and feeds the resize loop. A failing HUD is caught and emptied,
  never left to the frame loop, which would read the error as a dead renderer and
  drop the race to the 2D view.
- A hidden or inactive window draws nothing, and the browser can drop the canvas texture
  while it is out of sight: the view is repainted when the tab becomes visible and when the
  window becomes active again, so the first frame back cannot be a black canvas.
- A reallocated drawing buffer is empty until the GPU delivers the next frame, and the
  browser composites the empty canvas in the meantime - a black play field that lasts as
  long as the GPU needs for one frame. The frame that follows a reallocation therefore
  waits for the GPU (`presentNow`, `gl.finish`). The wait costs the work the player would
  have seen as black; without it a tier change on a slow GPU costs a full second of black.
- The empty buffer must last no longer than the picture that follows it. A tier change
  rebuilds the scene (shadow map, light pool, environment, composer) and that rebuild
  costs a slow GPU about a second, so the reallocation waits for the draw that fills the
  buffer again (`commitSize`), and everything expensive runs before it: the programs of
  the new tier are compiled while the canvas still holds the old picture (`warmUp`), the
  environment is built once per biome instead of once per tier, and the composer follows
  the resolution of the tier. A drifting car is what makes the governor change the tier,
  so the black play field showed up exactly while steering.
- The server answers a request for an older asset set with 409 "Asset version changed.
  Reload this page.". The asset loader reloads the page on that answer - once per conflict,
  at most three times per session, so a server that keeps changing cannot become a reload
  loop. Without it the model kit never arrives and the race runs on stand-ins.
- The dev server must deliver the files on disk. A dev build carries no version, so
  its service worker cache key (`?v=dev`) never rotates and a cache-first worker pins
  the scripts of the very first visit: later edits never reach the browser and the old
  code keeps running. The dev worker therefore goes to the network first, and the Aura
  Drift harness unregisters the worker and clears the caches before it loads the app
  modules, then reloads once - unregistering does not release the page the worker
  already controls.
- All DOM classes use the `agdrift-` prefix: the original `ad-` prefix was hidden by
  AdGuard/EasyList `[class^="ad-"]` rules, leaving a running but invisible app with no console
  error. Never reintroduce a prefix containing `ad`; verify
  `TestAuraDriftAvoidsAdBlockerClassPrefix` (covers every `aura-drift-*.js`, including
  `aura-drift-ui-cards.js`) and `TestDesktopAuraDriftAdBlockerBrowser` (which injects a real
  blocker rule).
- A partially loaded module set is handled: the shell checks required factories before boot,
  shows a translated `aura_drift.load_error_hint` panel with the missing file names, and degrades
  the optional WebGL2 post pass to a no-op (`post.degraded` in stats). `TestDesktopAuraDriftStaleLoaderBrowser`
  covers both cases. `window.AuraDriftApp.stats()` is a read-only per-window diagnostic.

## Work Guidance

## Verification

- Verify `TestAuraDrift*` and the browser checks `TestDesktopAuraDrift*Browser`
  (`AURAGO_RUN_BROWSER_SMOKE=1`), plus the Node checks listed in `documentation/aura-drift.md`
  (physics, tracks, balance, tricks, features, weapons, modes, camera, world, props, banter,
  assets, audio). The survey `TestAuraDriftSurveyBrowser` is opt-in (`AURAGO_AURA_DRIFT_SURVEY=1`).
  The technical guide is `documentation/aura-drift.md`.

## Child DOX Index

None.
