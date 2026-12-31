# AuraGolf

## Purpose

Play relaxing 3D minigolf holes solo or with friends on the same device. The app id is `minigolf`.

## Ownership

- Files in `ui/js/desktop/apps/`: `minigolf*.js`. Styles in `ui/css/`: `desktop-app-minigolf.css`.
- Related guides: `assets/minigolf/kit/AGENTS.md`, `assets/minigolf/models/AGENTS.md`.

## Local Contracts

- `minigolf` is a native Games app. `minigolf.js` owns window instances and lazy
  imports the isolated bundle from `js/vendor/minigolf/`. Build it with
  `node scripts/build-minigolf.mjs`; never reuse another app's renderer. The bundle is committed and the desktop and the browser test load it, not the sources, so every change to `minigolf-*.js` must rebuild it with `npm run build:minigolf` in the same commit; `npm run test:minigolf` fails on a stale bundle.
- `minigolf-ball.js` owns the ball markings, player name sprite and shadow. The scene creates and disposes them with the course.
- Scene, fixed-step Rapier physics, round model, views and audio have separate
  modules. Visible obstacles use physics poses. Keep one active ball, transparent
  non-colliding opponents, true cup openings and collision geometry from the
  exported Blender scene. Authoring sources live in `assets/minigolf/` (README and
  `kit/AGENTS.md`); regeneration is deterministic: `generate.py -- --only kits,courses`
  (plus `--course N`, `--worlds <ids>` or `--only previews`) under Blender 5.3.0. The
  course count comes from the worlds, so a full run prints `Wrote <count> courses to <dir>`
  and `--course N` prints `Patched course N in <dir>`. On Windows rerun a courses build
  that hits a transient export lock until it reports the courses, then validate with
  `node scripts/test-minigolf-assets.mjs`.
- UI modules: `minigolf-shared.js` is DOM- and three-free (palette,
  `MAX_NAME_LENGTH` = 24 code points, `POWER_STOPS`, `FLOOR_SURFACES` for physics
  and the map, `aimAlongPath(path, ball, cup, options)` for the start-of-turn aim, which measures
  its distances in 3D so a deck crossing its own lane is not the path for a ball under it (a
  caller without a ball height is compared in the plan view), `createQualityGovernor`). `minigolf-views.js` builds the shell,
  imports `-hud`, `-menus`, `-scorecard` and `-tutorial`, and merges the menus and
  scorecard functions into its view; `-hud` imports `-minimap`. UI factories receive
  `tr`, `esc` and `icon` as arguments. Register each new `tr` module in
  `desktopLocalI18nHelpers` (`ui/i18n_lint_test.go`).
- P2 renderer modules: `minigolf-looks.js` (pure data: `LOOKS`, `TIERS`,
  `lookOf()` reading the manifest `world`, `placementMatrix()`),
  `minigolf-post.js` (`createGradePass()`, static scene-linear contrast,
  saturation and restrained radial vignette), `minigolf-camera.js` (pure intro-flight maths), `minigolf-sky.js` (per-look sky
  dome, `createEnvironment()` PMREM, and for the moon a seeded 1,250-star field with
  a galactic band, colour tints, high-tier twinkling with diffraction spikes, three
  GPU-timed shooting stars and an Earth with drifting clouds, night-side city lights
  and an ocean glint), `minigolf-water.js`
  (open disc and the `water-shore` material), `minigolf-props.js` (kit materials
  from glTF extras, `buildProps()` instancing, the shared shader clock) and
  `minigolf-fx.js` (fixed particle pools, ball trail, rings, fireworks).
  `minigolf-scene.js` stays the owner: it caches kits and environments (fetched through
  `minigolf-models.js` together with the optional model pack),
  loads courses, runs the composer and exposes the public API. New modules import
  only `three`, `minigolf-shared.js` and each other; the pure parts are covered by
  `scripts/test-minigolf-look.mjs`.
- Optional model pack (`ui/3d/minigolf/models-v1/`, not written by `generate.py`; see
  `assets/minigolf/models/`): `minigolf-models.js` fetches a props kit and the models of its look
  together (`createKitLoader()`) and swaps the kit node `prop-<look>-<prop>` for the pack node of
  the same name (`applyModelPack()` keeps the kit's `aurago_prop` tags, radius and spin, with the
  height and triangle count of the pack manifest). `kitFor(id)` in `minigolf-scene.js` is the cache,
  `stats().pack` counts the swapped props since the scene was created (it adds up over the kits of
  one session), and a missing pack or a model that fails to load leaves
  the kit prop in place. Verified by `scripts/test-minigolf-models.mjs` (part of
  `npm run test:minigolf`) and `TestDesktopMinigolfModelsBrowser`.
- Moon sky effects are data-driven from `LOOKS.moon.sky` (`stars`, `galaxy`, `bandPole`,
  `galaxyCore`, `meteors`, `earth`). The whole sky freezes with `golfTime`; `setReduced(true)`
  additionally hides the shooting stars, and the `low` tier keeps the static sky without
  twinkle/sparkle or shooting stars (its `twinkle`/`motion` flags). `scene.stats().sky`
  exposes `{stars, sparks, meteors, activeMeteors, meteorOn, reduced}`; the browser smoke
  checks the moon field, that the other five worlds keep a clear sky (their night stars
  are shader stars) and that the four weather worlds simulate weather.
- Pirate Bay sea life (`world === 'pirate'` only; `low` tier drops and clears it,
  switching to another world clears it): `minigolf-sealife-paths.js` (DOM- and
  three-free deterministic contour loops, superellipse shore clearance, boids
  habitats, surfacing/leap schedules, `seaRemap`, `place`), `minigolf-sealife-shaders.js`
  (reusing `chat/ocean-life-shaders.js` GLSL chunks with lagoon absorption,
  superellipse `insideIsle` discard, fog, `NeutralToneMapping` and sRGB output)
  and `minigolf-sealife.js` (`createPirateSeaLife`, caching the existing
  `system-world/sea-life/v1/`, `chat-ocean-life/v1/` and `screensaver/abyss/v1/`
  GLBs across courses, instancing merged meshes, shark-scattered boids schools,
  leaping fish, dorsal-fin surface wake rings, whale surfacing/blow, and reduced-motion
  pose freeze). Counts: `medium` 7 reef sharks, 3 hammerheads, 3 turtles, 2 mantas,
  1 whale, 4 moon jellies, 6 fish schools; `high` 10 reef sharks, 5 hammerheads,
  4 turtles, 3 mantas, 1 whale, 6 moon jellies, 11 fish schools. `stats().seaLife`
  exposes `{ active, loaded, failures, tier, sharks, hammerheads, turtles, mantas,
  whale, jellies, schools, fish, visibleBig, visibleFish, drawCalls }`. Verified by
  `scripts/test-minigolf-sealife.mjs` (included in `npm run test:minigolf`) and
  `TestDesktopMinigolfBrowser`.
- Desktop pet mascots (`world === 'temple'` only; the other worlds carry none):
  `minigolf-pet-decor.js` owns the roster (`MASCOTS`: `kroko` the crocodile at
  1.7 m, `rexi` the T-Rex at 2.6 m, `MASCOT_WORLDS`), the pure placement
  (`petDecorCandidates(course, {propBounds})`) and the runtime
  (`createPetDecor({scene, course, ground, assetURL, tier, reduced, propBounds})`).
  The models are the shared Desktop pet GLBs (`/3d/pets/<folder>/model.glb`) and
  the curated stationary spectator packs (`/3d/aura-drift/pets/<folder>.json`,
  the same ones Aura Drift uses); the module never writes them. The spots come
  from the manifest of the loaded hole, never from the Blender build: beside the
  lane (half the lane plus its rails and the body radius away from the main route
  and every branch of it), on the island (the body reaches past the shore), clear
  of the solid props (ground cover may lie under the feet) and `MASCOT_GAP` apart
  from the other mascot. The height comes from a ray against the visible meshes
  of the course GLB; a spot in the water or under a bridge takes the next
  candidate. The mascots react to the ball (idle, greeting under 7 m, cheer under
  3.5 m), reduced motion freezes the skeleton, and the nearest one (low tier) or the
  two nearest ones (medium and high) within 70 m are drawn; they cast no shadow.
  `stats().mascots`
  exposes `{loaded, failed, total, visible, animated, folders, spots}`. Verified by
  `scripts/test-minigolf-look.mjs` (included in `npm run test:minigolf`) and
  `TestDesktopMinigolfBrowser`.
- P3 physics modules, DOM- and three-free so Node tests cover them. `minigolf-collision.js`
  (`readColliders(glb)`, `colliderDigest(groups)`) reads physics meshes from the course GLB:
  mesh nodes with the extra `aurago_collider` (`grass|sand|wood|stone|metal`), world
  transform through TRS/matrix and the parent chain in the term order of
  `export.glb_fixed_colliders`, bit-identical Float32 vertices welded per surface in triangle
  order, collapsed triangles dropped (their vertices stay), groups in that surface order as
  typed arrays. The digest (contract V1 in the P3 plan) must equal the Python
  `glb_collision`. `minigolf-mechanics.js` imports nothing: obstacle poses
  (`rotate|slide|spin|gate|boulder`), `validateObstacle|Mechanic` and the zone logic
  (bumper kick, boost, teleport, cannon) that the live step and `predict()` share through a ball
  adapter. Physics accepts typed mesh arrays, `course.gravity` (finite, 0 < g <= 20, default
  9.81), `metal` rails (restitution 0.80), obstacle parts `box|ball|cylinder` and `mechanics`.
  Only `rest|cup|water|out` end a shot; `impact`, `bumper`, `boost`, `teleport` and `cannon`
  only report (`lip` and `capture` too), and `predict()` returns `zone: 'teleport'|'cannon'|null` and `cup`. Verify with
  `scripts/test-minigolf-collision.mjs` and the mechanics, loop prototype and seam cases in
  `scripts/test-minigolf-physics.mjs`; the loop cases run at the gravity of every world that
  carries one (4, 9.81, 3.71) and pin the boost speed each loop needs with the pad 1.5 m ahead
  of it: 9 m/s at R 1.3 (moon), 12 m/s at R 1.4 and R 1.5 (Earth), 9 m/s at R 1.3 and 11 m/s
  at R 1.5 (Mars).
- Physics payloads: `lip` `{ speed }` (non-terminal, once per shot, the ball leaves
  the cup opening without dropping); `capture` `{ id, muzzle }` (a cannon takes the
  ball, at the entry); `bumper` adds `at`, `radius` and `speed` (horizontal, before
  the kick); `water` and `out` add `speed`; `rest` with `forced: true` after
  `SHOT_TIMEOUT` (the ball stays where it is). `predict()` returns `cup` by the live
  `dropsIn` rule. Over the cup opening the rim may lift the ball at most `LIP_HOP` metres (live step and `predict()`, one shared helper), because the rim corner otherwise throws fast balls off the course; pinned by the overshoot cases in `scripts/test-minigolf-courses.mjs`.
- Existing shots stay bit-identical (`dropsIn` keeps its arithmetic; the new events
  only read state). The 36 recorded routes in `ROUTES` of
  `scripts/test-minigolf-courses.mjs` must replay unchanged; a time-limit change
  needs a note.
- Weather and time of day (`pirate`, `temple`, `volcano` and `frost`; Moon Station and Tharsis keep their own sky):
  `minigolf-weather.js` is pure data and maths (`WEATHER_WORLDS`, `WEATHER_KINDS`,
  `MAX_PUDDLES` = 24, `normalizeSeed`, `randomSeed`, `isWeatherWorld`,
  `weatherOrdinal(courseIds, courses, index)`, `sunHeight`, `dayPhase`,
  `weatherCondition(seed, ordinal)`, `puddleLayout(course, condition)` → `{ specs, count }`,
  `puddleSpecs`, `weatherLook(look, condition)`, `formatHour`, `weatherLine`).
  The round seed (`round.seed`, optional in `round.v2`; a save without one gets a random
  seed when it loads and is written back) fixes kind, clock, wind, wetness and puddles of
  every hole, so all players of a round play the same sky; a hole never repeats the kind
  of the hole before it and the clock advances, the night faster than the day.
  `minigolf-weather-fx.js` draws the rain, ash or snow streaks (GPU-animated `LineSegments`) and the puddles
  (one `InstancedMesh`); Ember Caldera shows ash and Glacier Crown snow instead of rain, and
  neither wets the lane nor leaves puddles. `minigolf-weather-scene.js` owns the derived look, the
  environment maps (LRU of 8, key `world:seed:ordinal`), the storm lightning and
  `flagFly`/`windFlags`. The scene exposes `setWeather(condition)`, `setPuddles(list)` and
  `stats().weather`; `minigolf-sky.js`, `minigolf-water.js` and `minigolf-sealife.js` take
  `setLook(next)`. Night stars are procedural in the dome shader (`sky.nightStars`), so
  `sky.stars` stays 0. Physics: `rollDistance(speed, surface, wetness)`,
  `createPhysics(course, { weather })`, `setWeather({ wetness, puddles, count })` and
  `getPuddles()`; the probe keeps the first `count` candidates whose centre and eight rim
  points lie flat on grass or sand, in a throwaway world, so the live world stays
  bit-identical without weather. Wetness scales rolling (`WET_BRAKE` .5, `WET_DRAG` .35),
  a puddle adds `PUDDLE_BRAKE` 1.0 and `PUDDLE_DRAG` 2.2 over `PUDDLE_EDGE` .1 m. Wind is
  visual only. The setting `weather` (default on) is defined in `normalizeSettings()` and
  applies at once. Verified by the weather sections of `scripts/test-minigolf-look.mjs`
  and `scripts/test-minigolf-physics.mjs`, the seed cases in
  `scripts/test-minigolf-model.mjs` and `TestDesktopMinigolfBrowser`.
- For each world, `minigolf-horizon.js` builds one seeded background mesh
  (under 20,000 triangles, no shadows). For Pirate Bay and Jungle Temple
  `minigolf-archipelago.js` places islets, harbours, boats, shrines and waterfalls.
  For Moon Station `minigolf-orbital.js` places ring stations, satellites and debris.
  Both use `minigolf-backdrop.js` for coloured geometry, lit windows and the
  shared motion clock. Keep all scenery beyond the shore and leave the view
  to Earth open. For the other three worlds `minigolf-landmark-lights.js`
  batches depth-tested lights, chimney wisps and sparks for present kit nodes. Share
  the kit's motion switch and clock. Keep both meshes under the course root for
  disposal and outside collision, floor and obstacle discovery. Keep light offsets
  aligned with the Blender props in `assets/minigolf/kit/`. No extra asset fetches.
- P3 scene and game: `overviewFor(course, aspect)` (`minigolf-camera.js`, pure) returns the overview
  pose, `shadowHalf`, `waterRadius` and `fogScale`. An island half-axis up to 5.5 m keeps the
  fixed (10, 13, 14) view of the tee/cup midpoint (shadow ±9, water 60, fog scale 1).
  For all shipped courses, target the plan box of `path` and every `corridors` line.
  Fit the projected routes including raised loops to the viewport at 43° vertical FOV
  with room for the HUD. Holes 1–18 keep at least 28 m distance and 2.45 times
  the island half-axis to include the offshore landmarks. The optional aim camera
  looks 3.4 m ahead of the ball. On holes 1–18 `buildProps().revealBall` checks
  the close sightline against kit bounds after camera updates, even without motion.
  Hide only obstructing instances, including every primitive and spinning part,
  and restore them on orbit or zoom out. Keep collision and obstacle nodes intact.
  For fixed cover, the scene's small screen-facing locator draws only behind opaque
  surfaces using the inverse depth test. Dispose it with the scene.
  `scripts/test-minigolf-look.mjs` checks both 4:3 and 16:9 projections.
  Shadow ±max(9, island
  half-axis + 1.5) and water radius max(60, 5 · island half-axis) still cover the whole island.
  `fogScale = min(1, 21.56 / distance)` multiplies the look's `FogExp2` density in `applyLook`, so
  the fog over the lane stays consistent across viewing distances. Cap heavy weather
  fog and retain cool fill light through dusk on Pirate Bay and Jungle Temple.
  The scene follows the pose (orbit `maxDistance`, camera `far`, sun target at
  the island centre). `scene.load(course)` always reads the colliders from the GLB (manifest v2 has no
  `course.colliders`; an unreadable GLB or one without a `grass` collision throws `course_collision`) and resolves to
  `{ colliders }`; the game passes `{ ...course, colliders }` to physics and the lane map. Nodes with
  the extra `aurago_spin: { axis, speed }` turn about their local axis unless motion is reduced.
  `boost`, `teleport`, `cannon` and `bumper` events only play sound and effects (`spark` bursts,
  `scene.resetTrail?.()` on teleport, the `bumper` burst and flash) and never end `busy`.
  Developer route search lives in `scripts/lib/minigolf-routes.mjs` (`loadCourses`, `runShot`,
  `progress`/`remaining` along `corridors`/`path`, `findRoute`, `timedRoute`, `replayRoute`) with the
  CLI `scripts/minigolf-route-search.mjs [--dir] [--course id|number|look-NN] [--json]`.
- `settings(values, track, focus)`, `audioSettings(settings, track)` and
  `credits(tracks)` in `minigolf-menus.js` are the stable entry points for the
  settings, sound and credits panels.
- Model and HUD: `cancelShot(round)` (`minigolf-model.js`) drops a discarded shot so
  `beginShot` works again; `underParStreak(player, round, courses)` counts holes under
  par in a row. A hole ends after `shotLimit(par)` = `max(12, 2 · par + 2)` shots and
  records at most `strokeLimit(par)` = `shotLimit(par) + 1` strokes; the same limits bound
  a saved round, every finished hole's score and a best (`normalizeBest` sums the
  `strokeLimit`s of the courses of a mode), and `recordHole(best, round, course)` takes the
  course for its limit. A course without a par keeps 12/13, so existing saves stay valid.
  `hud.plaqueInfo({ distance, best, weather }, lang?)`, `hud.toast(key, values?)`
  and `hud.update(round, course, busy)` (the chip shows `strokes + 1` while busy) are
  in `minigolf-hud.js` with `formatDistance`; `holeStars(strokes, par)` and
  `starTally(best, courses)` are in `minigolf-menus.js`. New keys go into all 16
  locales after `minigolf.tutorial_skip`.
- Audio: `effect` takes the cue types `bumper`, `capture`, `lip`, `poof`, `fanfare`,
  `chime`, `low`, `best` and `turn` (`delay` clamped to 0-2 s, sounds from `playCue()`
  in `minigolf-audio-synth.js`); `ui` adds `card`, `select`, `switch-on` and `switch-off`.
- The first-putt introduction lives in `minigolf-tutorial.js`: `tutorialNext()` and
  `tutorialView()` are pure, and `createCoach()` renders its single bubble.
- Controls cover keyboard, mouse and touch: held arrow keys scale with frame time
  (Shift keeps fine steps), a one-finger Aim drag putts from anywhere, and
  optional persisted settings add a four-degree aim assist, per-turn camera
  framing behind the ball and roll following — all still usable under reduced
  motion. Visuals add a dotted aim line (`aimDots`, instanced spheres sized in pixels) with a color-graded power ring, penalty
  rest markers, name tags on ghost balls, a lane map with a persisted toggle, and
  the animated scorecard with grade badges, on top of the P2 look below.
- Polish round: `C` (Camera/Aim), `M` (lane map), `F` (to the ball) and `O` (course overview via `glideToOverview()`) work as single keys while no panel is open
  (`key()` in `minigolf-game.js`; a text field keeps its letters, a focused button does not). The aim dots travel along the preview
  (`AIM_FLOW_SPEED`) and taper (`AIM_TAPER`), hazard-bound trajectories tint the final 30% of dots toward red, a ring marks the first
  rail contact, a 3D pullback tether (`pullLine`) links ball to drag length, and the power ring, the bounce ring and the end
  marker keep a pixel floor (`AIM_RING_MIN_PX`, `AIM_END_MIN_PX`, `AIM_BOUNCE_MIN_PX`) on large courses (with `previewEnd` hidden on cup-in previews and colored by teleport/cannon/hazard); dragging back inside `DRAG_DEAD_ZONE` enters `cancel-zone` (dimming the power ring, hiding aim previews, and setting `data-cancel="true"` on the HUD meter). All of that stands still
  under reduced motion, like the breathing rest marker. `markBall` draws a darker equator ring, pole dot and subtle object-space dimple shading on a glossy (`roughness <= 0.30`) ball, so
  a rolling ball visibly turns; a raycast-cached ground contact shadow (`updateBlob`) sits directly on the floor below the ball across all quality tiers and scales/fades with air height. `putter` pivots around its grip (`PUTTER_GRIP_Y`) for aim pullback and an animated backswing/follow-through (`SWING_DURATION`) on strike unless reduced. `setGhosts` reuses a ghost and its name tag for the same player between turns (no canvas texture per
  turn); `load()` clears them, and `fitTags` hides a ghost closer than `GHOST_OVERLAP` to the active ball (two spheres in one place
  fight over the depth). `scene.offscreenDirection()` feeds `hud.cupPointer()`/`placePointer` (pure, tested), which keeps the
  edge arrow clear of the plaque, map and chips (`hudZones`). `map.update(..., aim)` draws the predicted trajectory polyline when available (falling back to the flat roll distance). Rolling ball follow (`followEnabled`) translates both `controls.target` and `camera.position` smoothly so the current viewing direction and zoom stay intact. The hint line and the toast stack share `.mg-bottom`, so a toast never covers the hint. The progress track and the menu
  brand bar take the world colours (`--mg-world`).
- P2 look: `LOOKS` (exposure, sky, fog, sun, rim, environment intensity, bloom,
  grade, water mode, FX palette) drives each world. The renderer uses
  `THREE.NeutralToneMapping` with per-look exposure, no hemisphere light, and
  `scene.environment` from the look's PMREM (kept per look for the scene's
  lifetime). The sun shadow camera covers ±9 m around the island (wider for large P3
  islands, see `overviewFor` below). `TIERS` (read
  through `tierConfig(tier())`) sets pixel ratio, shadows and `shadowRadius`, bloom,
  `fxaa`, `bloomScale`, clouds, twinkle, water motion and glints, scatter, motion,
  particle caps and the trail; the governor still chooses `auto`. Low has no
  shadow maps and no composer: `renderer.render` keeps native antialias and a soft
  radial-gradient `CanvasTexture` plane shadows the ball.
- P2 post/tier contract: Medium and High run `RenderPass` → `UnrealBloomPass` →
  `minigolf-post.js` grade → `OutputPass` → `FXAAPass`. The grade is static,
  scene-linear and `toneMapped:false`, with no time, grain or noise; FXAA consumes
  the display-referred output. Bloom is one-third of the physical drawing buffer on
  Medium and one-half on High (`bloomScale` 1/3 and .5). `PCFShadowMap` stays in use, with
  `sun.shadow.radius` 0/1.25/2 from `TIERS.shadowRadius`; Low bypasses the composer.
- Kits and course data: `props-<look>.glb` is fetched once per look per scene
  (`kitFor`, in parallel with the course fetch). A failed fetch resolves to null and
  the course plays without props. The kit owns the geometry; `buildProps()` makes one
  `InstancedMesh` per prop primitive with cloned, patched materials. A course switch
  disposes the props, sky, water and course tree; `dispose()` also releases the
  PMREM targets, pending kit trees and effects. Manifest use: `world` is the look
  (`lookOf()`: `pirate|temple|moon|volcano|frost|mars`, and a course of an unknown world throws
  instead of being drawn in the wrong one; the manifest has no `look`
  field), `path` drives the intro flight
  (no path, no flight), `props` are `[name, x, y, z, yaw, scale]` placements, and
  `worlds[].preview` feeds the menu cards. The game does not read `kits`; the scene
  reads `island` for framing. The game accepts only manifest `version` 2 with one `worlds` entry
  per six courses (`courses.length === worlds.length * 6`),
  `course-NN.glb` models and a string `collision.digest` per course; there is no v1 branch and no
  legacy world id (`garden|coast|night`) anywhere: `LEGACY_LOOK`, `WORLD_ALIAS` and the old icons and accents are gone.
- Node contract: `aurago_hidden` on the `rail-wood|stone|metal` collision nodes hides them at
  load (the collision stays in physics). `rail-trim` is plain decor. `water-shore` takes the
  shore material (`TEXCOORD_0.x` is the distance to the shore; animated foam). Only nodes
  with `aurago_spin` turn (teleporter rings, radar arm); the temple sun wheel is a static
  prop and the scene has no windmill pivot. `flag` waves about its pole on every tier
  unless reduced: the hoist is the pivot and the fly turns about that vertical axis.
  Reduced motion returns the flag to rest. The cloth is authored in world space, so
  the scene moves the node origin onto the hoist before the turn.
- Material extras (`patchMaterial`): `aurago_kind` picks the response. `foliage`
  with `aurago_sway` bends with height. `cloth` with `aurago_sway` uses the same
  wind, but a vertex within 3.5 cm of solid geometry of the same prop stays put
  and the effect grows out to 22 cm, so a flag stays on its pole. Both are scaled
  by the `golfMotion` switch;
  `emissive` and `glow` multiply their emission by `COLOR_0` and take
  `aurago_flicker`; `glass` loses its transmission (transparent at 0.55 opacity).
  `aurago_strength` is not read at runtime; the exported emission is used.
- Water and sky shaders: `createWater(..., island)` centers the water disc on `island.center`, computes lagoon depth from the superellipse island contour (`uHasIsland`), derives analytic multi-octave wave normals, shallow caustics and directional sun specular glints (`high` tier), switches on the look's water mode (`lagoon` Pirate Bay, `jungle` Jungle Temple, `lava` Ember Caldera with flowing veins under basalt, `ice` Glacier Crown with wind streaks between the floes, `void` for Moon Station and Tharsis without any disc), and places `#include <fog_fragment>` before `#include <tonemapping_fragment>` / `#include <colorspace_fragment>`. `minigolf-sky.js` shades sunlit clouds, adds a second distant Jungle Temple silhouette ridge, and renders a warm twilight terminator band on Earth.
- Effects: `burst(type, position, speed, info)` types are `strike`, `impact`, `water`,
  `cup`, `ace`, `win`, `boost`, `teleport`, `cannon`, `spark` (fallback glow burst), `bumper` (gold flash ring sized by `info.radius`) and `dust`; `info.surface` (`sand`) selects the sand cloud on a strike, and `wood`, `stone`, `metal`, `grass` or `sand` select the impact particles. A `water` burst throws glowing blobs on the lava sea and bright shards on ice instead of the lagoon splash. A 6-slot reusable ring pool (`playRing`) avoids overwriting concurrent rings (eagle/birdie cups emit an extra outer gold ring and extra sparkles; teleporters, boost pads and cannons emit dedicated bursts). Ambient glints, fireflies, embers, snow and dust read `ctx.island` bounds so Pirate Bay water glints always spawn outside the island contour. The
  rolling sand plume follows `update(dt, snapshot)` and its optional
  `snapshot.surface`. The pools are fixed buffers capped by `TIERS.particles`
  (confetti: half); nothing allocates per frame. The ball trail is 28 points (`NormalBlending` with speed-scaled width), on
  medium and high only, and shows once the ball moves faster than 0.6 m/s.
- Camera and effects: `glideToBall()` (0.4 s, keeps the view direction and a hand
  zoom, `userZoomed`, otherwise 3-8 m; no-op during the intro), `orbitCup(seconds)`
  (120° at 35°, 4-7 m, `false` when reduced), `shake(strength)` (0.25 s, added after
  `controls.update()`), `popBall()` (0.3 s) and `kickFlag(amount)`. `burst()` takes
  `bumper`, `ace` and `dust`; `strike` clears the trail.
- Tunables: `CUP_SPEED` (2.4 m/s), `SHOT_TIMEOUT` (20 s), `LIP_MARGIN` (.02 m) and `LIP_HOP` (.03 m) in
  `minigolf-physics.js`; `NEAR_MISS_RADIUS` (.7 m), `HARD_HIT` (6 m/s),
  `ACE_SCORE_DELAY_MS` (2200) in `minigolf-game.js`; `AIM_DOT_*`, `TAIL_*`, `FLAG_*`,
  `GLIDE_TIME`, `SHAKE_TIME` and `POP_TIME` in `minigolf-scene.js`; toast durations in
  `TOASTS` (`minigolf-hud.js`).
- Intro flight: `createIntro()` follows the path at 2.2 m behind and 3.2 m above,
  looking 2.5 m ahead, for 0.35 s per metre clamped to 2.5–6 s, and then settles
  on the overview pose. `scene.skipIntro()` ends it (returns true when one was
  running): pointer down on the canvas, wheel, orbit start, a strike burst and
  `setReducedMotion(true)` call it. `focusBall()` ends a running flight as well, and
  `minigolf-game.js` calls `skipIntro` on any keydown without consuming the key. A
  `frameTurn` queued during the flight runs after it.
- Reduced motion (OS/Desktop preference, `data-animations="false"` or the checkbox)
  skips the flight, stops particles, fireworks, sway, flicker, spin, flags and
  water and sky animation, and keeps the gold ring static. It also skips the glide, orbit, shake and pop, opens
  the flag without waving, keeps the cup glow at .8 opacity, and leaves only the
  rings of the effects. The ball
  trail stays. Low tier also drops scatter props, sway, flicker and spin, the
  composer (bloom/grade/FXAA) and the trail, and freezes the water.
- `stats()` also reports `look`, `props` (placed instances), `env` (environment
  set), `intro` (flight running), `trail` (visible trail points),
  `post: {fxaa, grade, bloom, bloomScale}` and
  `shadows: {enabled, size, radius}`. The camera and aim fields
  are `aimDots` (visible dots), `cupGlow`, `flagLift`, `orbit`, `tween`, `shake` (seconds
  left), `ballScale` and `userZoomed`. `triangles` and
  `calls` count the whole frame: `renderer.info.autoReset` is false and the counters
  reset once per frame. Before P2 they covered only the last composer pass, so only
  frame rates compare with older runs.
- Saves contain settled shots only. Pause, minimization and hidden tabs stop
  simulation/audio; closing releases GPU, WASM, audio, observers and listeners.
  Respect reduced motion while retaining gameplay obstacle movement.
- Storage: `round.v2` keeps the saved round with each player's colour and the weather
  seed; `best.v2`
  holds `set`, `rounds` (full and worlds only) and `holes` (per course, any mode);
  `settings.v1` holds `tutorial` (0–2, where 2 hides the introduction), `showMap`
  and the other fields. `normalizeSettings()` is the only place that defines
  settings fields, and `saveSettings()` keeps unknown stored fields. The v1 round
  and best keys are removed without migration, with a one-time notice when no v2
  progress exists.
- World ids are `pirate` (holes 1-6), `temple` (7-12), `moon` (13-18), `volcano` (19-24), `frost` (25-30) and `mars` (31-36); `WORLD_ICONS`, the accent
  tables in `css/desktop-app-minigolf.css` and the locale keys `minigolf.<worldId>` cover exactly these six
  (the P1/P2 keys `minigolf.garden|coast|night` are removed from all 16 locales). Optional card previews come from manifest
  `worlds: [{ id, preview }]`; the game accepts only relative image paths (webp,
  png, jpg, avif) without `..`.
- Styling uses `--mg-*` tokens aliased to Desktop `--vd-*` theme tokens, with no
  theme-name selectors. UI timers advance with the `frame()` loop, never
  `setTimeout`. `data-reduced` on the app root disables transitions and animations.
- While the panel is `menu` the footer `.mg-controls` is not rendered (CSS on
  `data-panel`; the stage resizes through its observers). `showMenu()` calls
  `hud.clearToasts()` first, so later toasts such as `progress_reset` still show.
  Taken colour swatches carry a strike line besides the dimming. With two players
  the podium renders two steps centred as a pair (`data-count="2"`).
- `inspect()` is additive: `hud` (`meter`, `bannerCount`, `banner`, `toasts`,
  `map`), `tutorial` (current step), `menuStep` (menu panel only) and `weather`
  (kind, phase, hour, wetness, puddles, seed, ordinal) with `weatherSetting`.
- Scene helpers `frameTurn`, `skipIntro()`, `setFollow`, `setAimCamera`, `setRestMark`,
  `panAt`, `screenPosition()`, `cancelDrag()`, the optional `info` argument of
  `burst()` and `stats().tier` are optional-callable (the game calls them with `?.`).
  `cancelDrag()` restores a changed aim from before the press and reports `onAim` with
  `phase: 'cancel'`.
- Audio is the `minigolf-audio.js` facade over `minigolf-audio-engine.js` (context,
  buses, limiter, voices, loops, reverb), `minigolf-audio-music.js` (crossfades,
  ducking) and `minigolf-audio-synth.js` (UI blips, ambience, impulse responses).
  AuraGolf must not load Synth Studio. Create no `AudioContext` and make no `fetch`
  before a user gesture (`unlock()`). Persisted zero volumes stay zero.
- Scene files are `ui/3d/minigolf/course-NN.glb`, `props-<look>.glb`,
  `previews/<look>.webp` and `manifest.json` (contracts in `assets/minigolf/README.md`
  and `kit/AGENTS.md`). A missing preview falls back to the drawn placeholder.
- Audio comes only from `ui/3d/minigolf/audio/`, generated from
  `assets/minigolf/audio/sources.json` by `scripts/build-minigolf-audio.mjs`.
  `--check` verifies SHA-256, the licences (sound effects must come from a
  `CC0-1.0` source; music may also come from a locally generated master marked
  `unverified`), the budgets (SFX ≤ 2 MiB, music ≤ 6 MiB, manifest ≤ 128 KB) and
  stray files. Never hand-edit `manifest.json`; change the
  recipe and rebuild. `REQUIRED_GROUPS` must equal the manifest SFX groups and
  every `AUDIO_CREDITS` entry must carry the licence of its source, which the
  credits panel shows.
- `pause()` suspends the context and freezes `position`. `setMusic('menu'|world)`
  and `setAmbient(world)` take the world id as is (unknown ids select the menu track or no ambience). `cup`,
  `cannon` and `win` duck the music. `effect('cannon'|'boost'|'teleport')` exists
  and is played by the game from the matching physics events.
- The browser test's zero-tolerance underrun assertion can flake under heavy
  machine load; rerun once before suspecting a regression.
- Validate `npm run test:minigolf` (model, `scripts/test-minigolf-look.mjs`,
  `scripts/test-minigolf-sealife.mjs`, UI, physics, asset, course and audio checks), `npm run test:synth-studio`,
  `node scripts/build-minigolf-audio.mjs --check`, `node scripts/build-minigolf.mjs --check`
  (6 MiB cap, pinned Three.js 0.188.0 and Rapier 0.21.0), `TestDesktopMinigolf*`,
  `TestFrontend_StaticI18nKeysExistInEnglishBundle` and the desktop bundle checks.
- `TestDesktopMinigolfBrowser` needs `AURAGO_RUN_BROWSER_SMOKE=1`. Functional
  smoke without screenshots uses device scale 0.5 and selects Low through Settings
  after initial load and fresh-profile reset to bound software-GPU cost. CSS viewport
  sizes stay unchanged; screenshots and benchmarks retain device scale 1 and their
  requested quality. Keep all physics/audio/input/layout checks within a 22-minute
  page deadline and the 30-minute CI test budget. This machine's
  headless Chrome reports `prefers-reduced-motion: reduce`, so the smoke emulates
  `no-preference` only for its first intro check, resets it, and then requires that
  later loads under reduced motion start no flight. It loads the finale of each world of manifest v2
  (the highest course number of the world, today `pirate-06`, `temple-12`, `moon-18`, `volcano-24`,
  `frost-30` and `mars-36`;
  `AURAGO_MINIGOLF_ALL_COURSES=1` loads every course) through the menus
  (`graphics.look` equals the world id, props and environment present; the moon sky reports
  stars, sparkles and shooting stars and follows the motion preference, the other five worlds keep
  a clear sky, and the four weather worlds show a weather kind, a clock and the round seed while
  Moon Station and Tharsis show none), checks
  `graphics.post`/`graphics.shadows` against the effective tier, and checks that the ball rests on its tee
  floor, which proves that the collision came from the GLB; the world cards are `full,pirate,temple,moon,volcano,frost,mars,practice`. `AURAGO_MINIGOLF_BENCHMARK=1`
  logs 240-frame 1920×1080 measurements per tier (run with `go test -v`).
  Browser/GPU measurements and human listening remain separate acceptance steps.
  Keep `minigolf.*` in all sixteen Desktop locales, including the
  `follow_ball`/`aim_camera`/`magnet`/`hole_map` and score-grade keys; settings
  persist `follow`/`aimCamera`/`magnet`/`weather`/`tutorial`/`showMap` additively.
  See `documentation/minigolf.md`.

## Work Guidance

## Verification

## Child DOX Index

None.
