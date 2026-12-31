# System World

## Purpose

Immersive 3D island city that visualizes the living AuraGo system. The app id is `system-world`; its files start with `sysworld`.

## Ownership

- Files in `ui/js/desktop/apps/`: `sysworld*.js`. Styles in `ui/css/`: `desktop-app-sysworld*.css`.
- Related guides: `assets/system-world/AGENTS.md`, `ui/3d/system-world/AGENTS.md`.
- `sysworld*.js` implements System World, the island city desktop app. The isolated Three.js 0.188.0 ESM renderer does not replace the
  legacy global used by other apps.

## Local Contracts

- System World (`sysworld*.js`, desktop app `system-world`): the island city, with a race boat, four small
  islands, information terminals, a games hall and a telephone booth. Purpose, owners and contracts below.
  Verify with the System World checks at the end of this guide.
  - Entry: `sysworld.js` owns the per-window lifecycle, menus, selection and the memory-artifact feed, and
    exposes `window.SysWorldApp = { render, dispose, inspect }`. The desktop loads the script with
    `loadAppScript('system-world')`; `desktop-foundation.js` maps the app to `SysWorldApp`. The classic
    modules share `window.SysWorld`.
    The entry imports `/js/vendor/system-world/city.esm.js` only when a window opens.
  - `sysworld-scene.js` is build input, not a classic script: rebuild with `node scripts/build-system-world.js`;
    `--check` verifies the output. Three.js is pinned to 0.188.0.
  - Strings use `sysworld.*` keys; the app name uses `desktop.app_system_world`.
  - Artifact feed: `sysworld.js` polls GET `/api/desktop/system-world/memory-artifacts` every 24 s
    (`delay = 24000`) and waits 90 s after a failure.
- Shared data (`sysworld-data.js`, `NS.data`): one read-only subscription set for all windows. The overview and
  world snapshot (`/api/desktop/system-world/snapshot`) refresh every 10 s, knowledge-graph nodes and edges every
  90 s, other sources every 15 to 60 s. A source older than max(45 s, 2.5 times its interval) is stale
  (`NS.worldRows`). Exports `subscribe`, `refresh`, `entities` and `normalizeSystemMetrics`.
- Controls (`sysworld-controls.js`, `NS.createWorldControls`): destinations, environment, audio channels and
  discoveries (stored under `aurago.desktop.sysworld.environment`, `.channels` and `.discoveries`), and the replay
  timer (every 2 s).
- HUD (`sysworld-hud.js`, `NS.createHud`, `NS.districts`, `NS.map`): title, read-outs, compass, district list and
  inspector. The other HUD modules each add one part through `NS.create*`:
  - `sysworld-hud-kit.js` (`NS.hudKit`): shared helpers, icons and popovers.
  - `sysworld-hud-dock.js` (`NS.createDock`): the dock.
  - `sysworld-hud-map.js` (`NS.createPlanMap`): the WebGL-free SVG plan of the island.
  - `sysworld-hud-views.js` (`NS.views`): rendered pictures, their camera data and the projection of the plan.
  - `sysworld-hud-pins.js` (`NS.createPins`): district pins; panel rectangles come from a ResizeObserver.
  - `sysworld-hud-overlays.js` (`NS.createOverlays`): telescope, hover read-out, tour card, messages and the photo bar,
    and the walking aids (`overlays.walk`). Walking with mouse and keyboard keeps the view free: one keys hint without
    buttons, until the visitor has walked once (`aurago.desktop.sysworld.walked`). The movement pad (four round
    buttons; climb and descend while flying) shows for `sw-touch` or `sw-pad-on` (help switch,
    `aurago.desktop.sysworld.pad`). `sw-touch` starts from `pointer: coarse` and follows touch, mouse-on-scene and
    movement keys. A pad button that gets hidden releases its key. On the boat the climb buttons give way to Boost and View (`boat(on)`),
    and the pad steers and throttles with the same W, A, S and D keys. Mouse look is the last dock tool while walking
    (`.sw-look`); no other dock button may move when it appears. Only `--sw-bar-h` is measured.
    Choosing to walk (`inst.walk`) locks the pointer at once, except for touch. Escape and every panel free it; a click
    on the scene takes it back, but never while a terminal, cabinet or the phone is held. A refused lock is no error.
  - `sysworld-hud-quiet.js` (`NS.createQuiet`, `NS.createPlaces`): quiet mode and the large place names. The opening
    shot starts quiet (in orbit mode, unless quiet mode is off or the interface has focus or an open panel): the HUD
    applies it while the arrival screen still covers the interface, and `arrival(false)` or any input brings it back.
    Only the first `ready()` does this.
  - `.sysworld` is a size container: `desktop-app-sysworld.css` arranges the HUD by width and, below 330 px (a phone held
    sideways), by height. The app never asks for more height than its window has.
  - `sysworld-hud-arrival.js` (`NS.createArrival`): the arrival and failure screen with loading progress.
- Scene and tiers (`sysworld-scene.js`, `createCity`):
  - Planting (`plant()`) starts when the city stands and runs beside the residents. `onReady` fires once the city is
    whole and planted; `GARDEN_PATIENCE_MS` (20 s after the city stands) bounds the wait, after which the gardens
    follow in the revealed city. A failed planting only warns. Harbour craft, gulls, sea life, the soundscape, the
    race boat, the terminal stands, the games hall and the telephone booth start after the first drawn frame and
    the planting. The island props start when the camera or the boat comes within 260 m of an island, or 8 s
    after the first picture (`isleProps.start()`). `firstLight()` draws one picture from the opening shot behind the
    arrival screen and waits for the graphics card (at most 6 s) before `onReady`; it does not count as a frame, so a
    stored time of day still applies at once.
  - Each tier has its own `renderer.shadowMap.type` number (`shadowType` in `sysworld-light.js`). The cascade count and
    taps are baked into the shader chunk, and the number is what keeps three from reusing the last tier's programs.
  - The tier also sets the boat's level of detail (LOD 0 at high and ultra, 1 at medium, 2 at low, coarser beyond
    60 m), the spray count and the wake maps (low uses the plain V). Automatic quality does not step while a visit
    is active or a held view is open.
  - Loading progress: `progress(stage, part)` weights ground 0.34, city 0.3, gardens 0.32 and life 0.04 (`SHARE`).
    The shown step only moves on: terrain, sea, city, gardens, residents.
  - Quality tiers: low LOD 2 at pixel ratio 1; medium LOD 1 at 1.25; high LOD 0 at 1.5; ultra LOD 0 at 2.
  - Automatic quality (`AUTO`) steps one tier at a time through low, medium and high. It uses GPU
    milliseconds when the nature build reports them and frame time otherwise.
  - Shadow maps (`sysworld-light.js`): low 1024 px with 6 taps; medium 1536 px with 12; high 2048 px
    with 20; ultra 3072 px with 32.
  - `levelView` eases the pitch to level (`easePitch`, `PITCH_TAU` 1.5 s) unless the user steered within
    `STEER_HOLD` (0.8 s). Entering a lobby levels it at once.
- Look (`sysworld-phases.js`, `export const PHASES`): the table of day, evening and night.
  `sysworld-nature-time.js` maps the clock or a fixed phase and the weather to one look. A change glides;
  `setEnvironment` before the first drawn frame applies at once, the painted sky included.
- Views and shots: `sysworld-view.js` (`createViewRig`): the rendered camera carries the mapped pose of the plan
  camera. `sysworld-shots.js` holds the home view, the intro flight (`INTRO`) and the tour (`TOUR`).
- Island mapping (`sysworld-land.js`, JS and GLSL twin of `assets/system-world/island/land.py`): plan space is the
  flat street grid of the simulation (metres, x east, z south). World space is the island. `toWorld`, `toPlan`,
  `mapPoint`, `unmapPoint` and `landHeight` convert between them. Whatever belongs on a building or a standing model
  (lantern, steam, sign) takes its place from `standPoint`, the twin of the shader's `landStand`: x and z follow the
  bend at the point itself, only the ground height comes from the model's origin.
  - The simulation and navigation stay in plan space.
  - `sysworld-land-view.js` patches three's shader chunks and handles culling, world-space objects, lights,
    picking and long-edge tessellation. Materials that hold world positions carry `defines.SW_WORLD` and
    `userData.world = true` (set in `sysworld-materials.js`). The PMREM shaders are exempt from the patch.
- Materials (`sysworld-materials*.js`):
  - `sysworld-materials.js` keys the island's model materials by the names in `assets/system-world/island/kit.py`.
    Without passed texture sets it calls `createMaterialSets`. `satin` is a bronze with a rougher finish (roughness
    .58); `flask` is clear glass whose shader branch is `SW_FLASK` (`sysworld-materials-glass.js`).
  - `sysworld-materials-shaders.js`: one surface shader; a uniform picks the kind.
  - `sysworld-materials-glass.js`: the `SW_GLASS` facades and the `SW_CLEAR` glass.
  - `sysworld-materials-geometry.js`: per-geometry facts used by the materials.
  - `sysworld-materials-room.js`: room lamplight per pixel (`ROOMS`, lamp tables).
- Model source: `model(id, lod, kit)` in `sysworld-scene.js` takes a design from the island kit whenever the kit has
  it; only a design that is missing there (today the gull) comes from the named older folder.
- Texture sets (`sysworld-terrain-textures.js`, `createMaterialSets`): two texture arrays shared by terrain, paving
  and walls. `sysworld-nature.js` (`stones()`) keeps one object for the life of the world. Terrain, ground and city
  bind its `uniforms`; a quality change calls `use(q)`, which swaps the arrays inside the same object.
- Draws and compilation:
  - `sysworld-draws.js` (`createCityDraws`) merges static and moving meshes into batches. Originals stay in the
    scene and are hidden on layer 31 (`HIDDEN_LAYER`); shadow casters use layer 1 (`SHADOW_LAYER`).
    `twin(material, key, own)` returns a keyed copy of a material with optional own properties (for example `side`).
  - `sysworld-compile.js` (`compileObjects`, `compileMaterials`) compiles ahead of the first draw through
    `renderer.compileAsync`. Compile with the geometry that is drawn later: its attributes (normals) are part of the program.
    Materials that only bake go through `retireMaterials`, because Chrome 159 raises a WebGL error (`INVALID_VALUE`,
    `glGetProgramiv`) for a program deleted before its compilation was reported.
  - `sysworld-pick.js`: landmark picking tests one block of columns per landmark (a cheap pointer test).
  - `sysworld-nature-markers.js`: ring, veil and ripple of the chosen and hovered district, and one lantern on a mast
    on each landmark's highest point (`CROWNS`, in model metres), in the district's state colour. A landmark that
    changes its height or shape needs a new entry there; `foundryVents` in `sysworld-layout.js` is the same for the
    steam and its hiss.
- Contact shadows: `sysworld-contact.js` (blob shadows under residents, the companion and hover robots) and
  `sysworld-kit-contact.js` (per-design footprint shadows, one draw per design).

Nature and sky (`sysworld-nature*.js`, `sysworld-sky*.js`, `sysworld-atmosphere.js`):

- `sysworld-nature.js` (`createNature`): the island without its city: sky, terrain, sea, sun, post chain, weather,
  running water and planting. `sysworld-nature-build.js` holds the pure heavy build steps; `sysworld-nature-worker.js`
  runs them in a worker, and `sysworld-nature-jobs.js` falls back to the main thread when no worker is available.
- `sysworld-nature-gpu.js`: GPU frame time through `EXT_disjoint_timer_query_webgl2`; null without the extension.
- `sysworld-nature-weather.js` (`createRain`): rain, splash rings and distant lightning.
- `sysworld-sky.js` (`createSky`): cloud panoramas, the dome with sun, moon and stars, and the light maps.
  `sysworld-sky-panorama.js` paints the panoramas as tile jobs (GLSL in `sysworld-sky-paint-shaders.js`).
  `sysworld-sky-shaders.js` exports `SKY_GLSL`. `sysworld-sky-field.js` places the cumulus shapes.
- `sysworld-atmosphere.js`: the harbour swell and wind, pure functions of the clock. Its `seaHeight` is the height
  that `sysworld-harbour.js` (hull heave and pitch) and `sysworld-sound-beds.js` (lapping) read, so boats and sound
  stay in step with the sea.
- Sea: `sysworld-sea.js` is a camera-centred polar grid out to 6 km in world space. `sysworld-sea-field.js` derives
  the shore data from the height field. `sysworld-sea-waves.js` (`createSeaHeight`) is the eight-wave Gerstner
  swell. `sysworld-sea-shaders.js` holds the sea GLSL. `sysworld-sea-textures.js` renders the ripple slope maps and
  the sun shadow (`createSeaTextures`, `createSunShadow`).
  - `sysworld-wake.js` (`createWake`) owns every sea uniform whose name starts with `swWake`: foam and height maps
    (`wakeSize` 320 m square, 512 or 1024 px foam, 384 or 640 px height by tier) that follow the boat. The low tier
    compiles `SW_WAKE_PLAIN`, a plain V from the boat's pose. The scene sets `swWakeLamp` from the boat's `beam`
    (search-light brightness). `swWakeTower` and `swWakeTowerAt` carry the lighthouse's beams (`isleProps.onWater`),
    which the sea shader lays on the wave flanks; no glitter plane lies over the water. `HULL_GLSL` in `sysworld-sea-shaders.js` carries the hull cut-out of the sea,
    `GONDOLA_GLSL` the one of the open gondolas at the quay (`swSeaCut` is both). A new open boat whose floor lies below
    the waves (0.2 m at the quay) needs its own cut.
    `swBoatBelow` ends the race boat at the waterline: below it the sea shows the bed beside the boat, never the bottom,
    rudders or screws. The contact foam at hulls, buoys and rocks reads its lace where the surface is (`P.xz`), not where
    the ray meets the wall behind it, or it hangs down as white stripes. Check water changes from the side on `low` and
    `medium` too, afloat and pulling away in the shallow harbour.
  - `sysworld-boat-spray.js`: the boat's spray, a fixed particle pool whose size is `sprayCounts` by tier (160, 420,
    900, 1600), emitted along the chines and the stern and shaded in its own shader.
- Light and post: `sysworld-light.js` (`SunLight`) fits and filters the sun's cascades in one depth atlas and needs
  `BasicShadowMap`; `sysworld-light-shadow.js` holds the cascade GLSL. `sysworld-post.js` runs the multisampled HDR
  scene through the grab for water, ambient occlusion, fog, light shafts, bloom and the grade. The scene renders with
  `NoToneMapping`. `sysworld-post-shaders.js` holds its shaders.
- Terrain (`sysworld-terrain*.js`): `sysworld-terrain.js` builds the island ground outside the city, the sea floor
  and the horizon islands; `sysworld-terrain-material.js` is its standard material; `sysworld-terrain-cliffs.js`
  turns the height field into rock; `sysworld-terrain-boulders.js` places fallen blocks; `sysworld-terrain-far.js`
  builds the horizon islands.
  The drawn rock stands up to several metres off the height field. `terrain.heightAt` decides what belongs where;
  whatever stands, falls or walks on the ground uses `terrain.surfaceAt` (`drawnGround`, the highest drawn triangle).
  Near trails, levelled places and props of the small islands (`pathDistance`) the cliffs keep to the height field,
  because the Blender props are built on it. `scripts/test-system-world-hovering.mjs` fails when something hovers.
- Plants: `sysworld-plants.js` (`createPlants`) draws instanced levels of detail, far impostors, wind and meadow.
  `sysworld-plant-assets.js` loads `island/plants` and bakes the far impostors. `sysworld-plant-grass.js` keeps
  meadow grass cells in a fixed pool. `sysworld-plant-material.js` holds the vegetation shaders.
  `sysworld-plant-scatter.js` plants the wild island from the terrain fields, seeded; `settle` then puts each plant on
  the drawn ground and leaves out those without a footing.
- Water (`sysworld-water*.js`, `sysworld-waterways.js`): `sysworld-water.js` renders the running fresh water after the
  opaque world, reading `post.grab`. Its parts:
  - `sysworld-water-canals.js`: the two canals (level pools, weir cascades, the mouth into the harbour, petals).
  - `sysworld-water-falls.js`: the two mountain falls, stream bed, plunge pools and the wet rock beside them.
  - `sysworld-water-models.js`: water of kit models (flat water surfaces, fall sheets, fountain jets), baked into the shared buffers.
  - `sysworld-water-geometry.js`: growing vertex lists with a fixed layout, the rock under the falls and sun visibility.
  - `sysworld-water-shaders.js`: the GLSL of the level surfaces and falling sheets, in world space.
  - `sysworld-water-spray.js`: spray and mist as camera-facing quads driven by the clock.
  - `sysworld-water-textures.js`: deterministic tiling noise and ripple maps, built at start-up.
  - `sysworld-waterways.js`: the running-water layout, with two canals at plan x = -18 and 18.

City ground (`sysworld-city-*.js`, `sysworld-ground.js`, `sysworld-layout.js`):

- `sysworld-city-ground.js` (`createCityGround`): paving, terraces, stairs, canal basins, bridges, quay, tram track
  and planted beds. Plan positions; plan y is measured above the draped ground. Its helpers are
  `sysworld-city-kitbag.js` (kit placements, planting spots, colliders, walkable heights and contact stamps),
  `sysworld-city-mesh.js` (geometry builder, emitted in plan space with world target heights),
  `sysworld-city-ground-shaders.js` and `sysworld-city-stone-shaders.js` (GLSL of the horizontal surfaces and the
  standing masonry), `sysworld-city-paving.js` (the one continuous floor, its height data and plot settings),
  `sysworld-city-pieces.js` (kit pieces of the ground, instanced with a level of detail per piece), `sysworld-city-beds.js`
  (lawns, basins, pergolas and tree pits), `sysworld-city-canals.js` (canal stone and bridges), `sysworld-city-edges.js`
  (where the city meets the island), `sysworld-city-garden.js` (trees, lawns, hedges and groves), `sysworld-city-plan.js`
  (pure floor levels, retaining walls, stairs and bridges), `sysworld-city-space.js` (where something may stand),
  and `sysworld-city-walls.js` (terrace walls, walls of the climbing streets and the grand stairs).
- `sysworld-layout.js`: roads, clear building plots, station platforms and walkable surfaces, in metres with Y up.
- `sysworld-ground.js`: the pure street ground profile (kerbs, crossings and end caps).
- `sysworld-furnishing.js`: placement rules for the furnished city (`SIZES`, `RESERVED`, `LAMPS`).
- `sysworld-colliders.js` (`installCityColliders`, `kitCatalog`): solids of the enterable buildings, installed into
  the shared traffic world.
- `sysworld-traffic.js`: the shared, scene-independent swept collision checks (`createTraffic`, `fixedSteps`,
  `bodyShape`).
- `sysworld-exploration.js`: the pure navigation contract (rooms, ground height, walkability, daylight), shared by the
  renderer and the deterministic tests.

Island city objects (`sysworld-island-city*.js`, `sysworld-kit*.js`, `sysworld-materials-room.js`):

- `sysworld-island-city.js` (`createIslandCity`): the island's city objects, created and disposed by the scene. It
  owns the materials, kit, landmarks, ground, plants, furniture, lamps, boats and small life.
- `sysworld-kit.js`: loads the island kit (`island/kit`), caches per design and level, and instances props in 48 m chunks.
  `createKit` and `createMaterials` get the island's `load(file, type)`; it versions every address on its own. Never
  join a file name to `resourceURL('/')`: in the desktop that address already ends in the version query.
- `sysworld-island-city-lod.js` (`swapLevel`): swaps the drawn meshes of a placed model for another level of the same design.
- `sysworld-island-city-layout.js`: district anchors, furniture, lamps, trees, boats and solids.
- `sysworld-island-city-places.js`: where the living machines and the civic landmarks stand (data only).
- `sysworld-island-city-goals.js` (`leisurePlaces`): the spots where residents spend free time.
- `sysworld-island-city-walk.js` (`worldHeight`): walking rules over the draped ground, canals and walls.
- `sysworld-island-city-life.js`: petals, butterflies, fireflies, birds, steam and lamp halos, instanced.
- `sysworld-island-city-dress.js`: island materials for models that are not in the island kit, and the robot part marks.
- `sysworld-materials-room.js`: see Materials above.
- `sysworld-island-sound.js`: the island's positioned sound beds and one-shots from `island/audio/`.

Residents, society and the visitor (`sysworld-life.js`, `sysworld-navigation.js`, `sysworld-places.js`, ...):

- `sysworld-life.js` (`createCityLife`): five robots on the street routes (`robot-` designs, `ROLES`).
- `sysworld-navigation.js`: pure street navigation (`streetCurve`, `createNavigator`): routes, lanes and obstacle circles.
- `sysworld-places.js`: the waypoint graph and wayfinder (`createWayfinder`), the living and landmark places; it
  re-exports the island's places.
- `sysworld-society.js`: the residents' society (wayfinder and social signals). `STAIRS` snaps a resident's feet to
  the stair treads (`treadCentre`); presentation only.
- `sysworld-signals.js` (`createSocialSignals`): local handshakes between residents, decorative only.
- `sysworld-machinery.js` (`createMachinery`): the living machines and their point particles.
- `sysworld-parts.js` (`createPartInstances`): instanced moving parts of kit designs (banner cloth, skiff rigs, buoy
  lanterns, gull wings).
- `sysworld-footing.js`: pure footing: a critically damped height spring, the two-bone leg solve, the stance weight,
  `adaptFeet` with the optional stair snap, and the visitor's street hop (`HOP_SPEED`, `hopStep`).
- `sysworld-lobbies.js`: the registry of the enterable buildings (podiums, stairs, halls, doors, solids, lobby graph).
  `scripts/test-system-world-lobby-contract.mjs` covers the contract.
- `sysworld-lobby-render.js` (`createLobbyRender`): loads and shows the `lobby-*` interiors of the island kit, using `LOAD_DISTANCE`
  and `HIDE_DISTANCE`. Interiors are not part of the first display.
- `sysworld-experience.js`: the visitor: rides, the sky deck and its viewers, the lobby doors and the hover flight.
  `endRide()` seats the visitor's body on a free spot (`seat()`, through `traffic.relocate`).
- `sysworld-hover.js` (`createHoverFlight`): the hover-pack flight. Pure and deterministic: the caller supplies
  collision (`clear`), the street level (`ground`), where a visitor may stand (`walkable`) and the reduced-motion
  preference (`reduced`).
- `sysworld-drones.js` (`createDrones`): six courier drones on smooth closed patrol loops.
- `sysworld-companion.js` (`createCompanion`): one decorative quadruped that patrols the quiet plot between the x = 18
  street and the missions pavilion, loaded from `spot.glb` (BSD-3-Clause).
- `sysworld-gulls.js` (`createGulls`): a small flock; even gulls circle the harbour mouth and odd ones circle the barge.
- `sysworld-harbour.js` (`createHarbour`): harbour traffic (launch, barge, skiffs and buoys). The hulls float on the
  sea height from `sysworld-atmosphere.js` (`SEA_LEVEL` -3.2 m). With the island installed (`landActive()`) the craft
  sail `ISLAND_ROUTES` and the channel buoys stand at `ISLAND_BUOYS`; `isles_land.py` dredges the fairway between them.
  `craft()` and `circles()` are what the race boat must not sail through.
- `sysworld-sealife.js` (`FOLDERS`): the sea life. `sysworld-sealife-paths.js` holds the data and the closed-form motion
  with no DOM and no three.js; `sysworld-sealife-shaders.js` (`createSeaMaterials`) reuses the chat's GLSL chunks.
  Animals below the surface are drawn at its height, so `outsideHull` cuts them out of the race boat's cockpit with the
  same `swWakeInHull` test as the sea.
  `FOLDERS` maps the kinds to `system-world/sea-life/v1/`, the chat ocean life and the abyss creatures.
- `sysworld-hologram.js` (`createMemoryHologram`): the memory archive hologram above the archive roof (roof 21 m).
  Artifacts are drawn as canvas text only, never as markup.

Sound (`sysworld-audio.js` and the `sysworld-sound-*.js` modules):

- `sysworld-audio.js` (`createCityAmbience`): the opt-in mixer. Its bus chain ends in `LIMITER`, a
  `DynamicsCompressorNode` (threshold -10 dB, ratio 12), followed by a fixed trim of 0.607 and a ceiling of 0.89.
  Keep the compressor, trim and ceiling together; measure with `scripts/system-world-sound-survey.mjs`.
  `INDOOR_GATE` (0.5) keeps indoor events behind closed glass. The mixer builds the foley, zones, space, beds, movers,
  room tones, recordings, music and island sound.
- `sysworld-music.js`: two media decks that cross-fade. `createMusicState` and `stepMusic` are the pure state machine.
- `sysworld-effects.js`: bounded procedural world cues (tram, door, lift, discover, hover) in local Web Audio.
- `sysworld-foley.js`: procedural robot foley. A footfall on a hard surface also plays one slice of the recorded
  `steps` file (`PAIR.sample`).
- `sysworld-voice.js` (`createTowerVoice`): transient tower speech on a quiet spatial bus. One cancellable POST to
  `/api/desktop/system-world/voice`; after an unavailable reply the next request waits 60 s.
- `sysworld-zones.js`: pure sound zones (harbour, canyon, green, plaza, height share, interior rooms, `doorState`,
  `surfaceAt`, `LANDMARKS`).
- `sysworld-sound-space.js` (`createSoundSpace`): glass between listener and city, reverb sends and convolvers, and the
  room bus. The tier chooses the convolvers.
- `sysworld-sound-beds.js`: zone-shaped beds: wind, lapping at the quay (`seaHeight`), steam, traffic wash, rain and patter.
- `sysworld-sound-movers.js` (`MOVERS`): tram hum, clacks, hover whirs, the launch and the barge, and the gull call positions.
- `sysworld-sound-rooms.js`: room tones with sparse room events (`MAX_ROOM_EVENTS` 6). A tone change fades over `FADE` (0.6 s).
- `sysworld-sound-frame.js`: the per-frame sound input (clocks, wind, trams, companion, door openness), filled in place.
  `sysworld.js` forwards `onSoundFrame` to it.
- `sysworld-sound-recordings.js`: the six CC0 loops (`water`, `leaves`, `birds`, `gulls`, `city`, `rain`) and the two
  one-shots (`tram`, `steps`), read through `buffer(id)` and `slices(id)`. Low loads only `water`, `city` and `rain`,
  and no one-shots. A file that fails to load stays silent and is not retried.
- `sysworld-boat-sound.js` (`createBoatSound`): three engine loops (`boat-idle`, `boat-cruise`, `boat-full`) mixed by
  revs (`engineMix(revs)`), a water loop at the hull, the one-shots `boat-start`, `boat-slam-1..3`, `boat-ground` and
  `boat-moor`, and `boat-near` (announces only that the files will be wanted). Files come from `island/audio/`;
  at most `MAX_SHOTS` (6) one-shots play at once.
- `sysworld-place-sound.js` (`createPlaceSound`): sounds of single things at world positions. One-shots: `booth-door`,
  `phone-lift`, `phone-hang`, `coin`, `chest`, `windchimes`, `message`. Loops: `fire` and `arcade-room`, set by
  `<loop>-loop` with a level 0..1. Gain falls off with distance (`reachGain`) and sides by `bearingPan`.
- `sysworld-phone-tones.js` (`createPhoneTones`, loader entry `system-world-phone`): the booth's tones. Ring
  425 Hz for 1 s with 4 s rest, busy 0.48 s on and off, the special information tone 950, 1400 and 1800 Hz, the
  dial tone 425 Hz continuous, DTMF keys and a relay click.

Visitor outside the street (the world visit, `sysworld-visit.js`):

- `createVisit` owns the picture camera in world metres while it is active; `experience.world()` hands that pose to the
  scene, and the plan camera follows it (`rig.toPlan`). Visit states reported through `onChange`: `off`, `boarding`,
  `boat`, `mooring` (docking, then stepping ashore), `island` and `choose`. `choose` is reduced motion: the controls
  panel lists the islands and "Back to the quay" (`sysworld-controls.js`). `goTo(id)` jumps to a berth at once; at the quay the
  visitor then looks down at the boat (`visit.home`), while coming home by water ends with the view of the city.
- Keys: W and S throttle (Up and Down too), A and D steer, Shift boosts, V toggles chase and helm (`toggleView`),
  E docks or boards and steps ashore, Escape leaves. Dragging or pointer lock turns the camera. The keys are read in
  `sysworld-scene.js`. A berth offers E within 20 m and under 7 m/s (`voyage.near()`); `sysworld-visit.js` owns the
  quay stop (range 4 m).
- Leaving the visit (Escape) settles the boat at the quay (`visit.leave()`), so the boat can be boarded from the city again.
- Stops and held views (`sysworld-stops.js`, `sysworld-experience.js`): a stop is `{kind, id, x, z, range, world,
  label, start, screen}`. `hold(spec)`, `release(kind?)` and `held()` own the held view of a glass or the booth; the
  held view also gives the world pose. A glass with `screen.exitKey: false` keeps E as a game key. `stepBack()` is Escape's one step: held view, then seat, then visit. Overlays that type or
  play carry `data-sw-own-keys`, so H (photo) and `/` leave them alone.
- Race boat physics (`sysworld-voyage.js`, pure): fixed 1/120 s step. Cruise 15 m/s, full 31 m/s (`boost`),
  reverse 4 m/s, buoyancy on seven bottom points against `sea`. Water shallower than `shallow` (0.7 m) pushes the
  hull back. Obstacles: `circles()` (harbour craft and buoys) and `boxes` (jetties, moored craft). Open sea ends at
  620 m (`edge`); from 520 m
  (`current`) a current turns the bow home and `sysworld.hook.current` explains it. Cast-off is its own phase
  (`cast`, `castTime`, `castAstern`); `near()` is null while docking, moored or casting off.
- Berths (`sysworld-isles.js`, data only): `BERTHS` are the quay (`HARBOUR_PLAN`, plan 29, 84.5) and one jetty per
  island. `JETTIES`, `ISLES`, `DECK_Y` (.585 m) and `isleAt()` are shared with the walk and the props. The ground comes from `assets/system-world/island/isles_land.py`; the places must match there and in
  `models/isles.py` (`scripts/test-system-world-isles.mjs` compares them).
- Race boat view and model (`sysworld-boat.js`, `sysworld-boat-camera.js`): `createBoat` returns `start`, `setTier`,
  `update` and `dispose` plus a `beam` getter (search-light brightness, the source of `swWakeLamp`). Its LOD follows the
  tier (see Scene and tiers). The chase and helm cameras are `sysworld-boat-camera.js`; the helm eye and the
  camera limits are `boatCameraLimits`. Instrument needles read `state.speed`, `state.revs` and `state.rudder`;
  the robot at the wheel is `DRIVER` (`robot-technician`). `sysworld-boat-sound.js` and `sysworld-boat-spray.js` are
  described above.
- Information terminals (`sysworld-terminal-stands.js`, `sysworld-terminal*.js`): six stands, `TERMINALS` in the
  city (quay, market, atrium, west, plaza) and one at the lighthouse. The glass is `GLASS` (0.80 x 0.50 m, leaning
  38 degrees). `near` means the viewer is within 25 m (`NEAR`), where the idle glass repaints once a second; detail
  changes at 18 m and the stand is hidden beyond 150 m. Each canvas gets `canvas.swStand`, the input of the pages.
  `HOME` in `sysworld-terminal.js` gives each terminal its page (atrium overview, quay missions, market services,
  west map, plaza events, lighthouse map). Pages: `PAGES` in `sysworld-terminal-pages.js` (overview, missions,
  events, services, map). `sysworld-terminal-data.js` builds pure views with the states loading, ready, empty,
  offline and error. Open pages read `GET /api/desktop/system-world/history` (every 60 s, overview) and
  `GET /api/desktop/system-world/events?since=&after=` (every 10 s, events). Those routes need the Desktop admin
  scope (`handleSystemWorldRead`). The map shows residents, trams, the boat and the visitor; a tap on an island
  or the harbour calls `city.goTo`.
- Arcade (`sysworld-arcade-hall.js`, `sysworld-arcade.js`): the hall and four cabinets (`CABINETS`: `regatta`,
  `galaxa`, `corallo`, `pinball`), grown 1.25 times above the kit's metres. Cabinet stops have kind `cabinet` and
  `screen.exitKey: false`. `setAttract(id, canvas)` paints the idle pictures; a canvas may carry `swFrame`
  (20 fps while near and in view, never under reduced motion) and `swStill`. `sysworld-arcade.js` mounts the game
  over the glass, slows the city (`pace`) and ducks its sound (`setDuck` 0.75) while playing, and leaves through
  Escape. High scores are kept per cabinet under
  `aurago.desktop.sysworld.arcade.best.<id>`; AuraPinball keeps its own store. The games load from the lazy entry
  `system-world-arcade` on the first E.
- Games: `sysworld-regatta-sim.js` (Regatta 88 rules, pure, 1/60 s steps, five legs),
  `sysworld-regatta.js` (cabinet, input, sound), `sysworld-regatta-view.js` (pixel water and the pseudo-3D picture),
  `sysworld-regatta-art.js` (`SysWorldRegattaParts`: sprites, pixel font, shared constants). Corallo:
  `sysworld-coral-sim.js` (seeded brick breaker, 14 levels, 3 lives, at most 6), `sysworld-coral.js` (cabinet),
  `sysworld-coral-view.js` and `sysworld-coral-art.js` (sprite sheet `corallo.webp` and frames of `atlas.json`).
  `sysworld-game-synth.js` (`SysWorldGameSynth`) is their small FM and noise synth. Galaxa and AuraPinball run as the
  existing `galaxa-deluxe` and `pinball` apps inside the glass.
- Telephone booth (`sysworld-booth.js`, `sysworld-phone.js`): the booth has one stop of kind `booth` without a
  `screen`; its `setBooth(true)` shuts the door, lifts the receiver and holds the view inside (`TIMES`). The
  booth shows `SysWorld.boothLine` = `{state: dial|ring|talk|fail|end, dialled, key, since, until, lookX, lookY,
  voice(), lifted}`. `sysworld-phone.js` dials a fixed three-digit number by itself, checks the Live Speech
  profile, then rings: `start({surface: 'desktop', noTakeover: true, profileId})` on the runtime. The call is
  picked up on the ring cycle (`RING_CYCLE`) after `MIN_RING`. Its own session is the only one it stops (`releaseSpeech`). The profile is the last one
  chosen (`aurago.realtimeSpeech.profileId.v1`) or the configured default. Failure codes map to one sentence each.
  Captions default on (`aurago.desktop.sysworld.phone.captions`). `hangUp()` is harmless without a call.
- Telephone line (`ui/js/realtime-speech/phone-line.js`, see `ui/AGENTS.md`): the booth lays the line on the
  shared audio output at ring and removes it at hang-up. The filter `AuraRealtimePhoneLine` is loaded by the lazy
  entry `system-world-phone` with the tones.

### App theme bridge

- Sysworld HUD uses `--sw-*` aliases mapped to `--vd-theme-*`. The 3D canvas
  and vignette stay a dark work surface (`#020208`). Brand cyan
  (`--sw-accent`), event/tone semantics, and `.sw-btn.active` stay. Do not put
  `.sw-btn.active` in a bridge group of `desktop-app-common.css`.
- The narrow Sysworld layout measures the control bar and publishes its height
  as `--sw-bar-h`; the inspector, plan, tour, message, street help and the rail
  height derive from it. Do not hard-code a bottom offset for those panels.
  The email export in that bar is the same envelope icon as in every other app.

### Texts and formats

- System World shows localized timestamps; compact uptime reuses
  `desktop.system_info_uptime_days_hours`, `desktop.system_info_uptime_hours_minutes`
  and `desktop.system_info_uptime_minutes`. Budget uses `desktop.looper_cost`;
  success rate and identity rows use `sysworld.panel.success_rate` and
  `sysworld.panel.id`. Interpolation goes through `inst.ctx.t`.

## Work Guidance

- Keep System World's data, HUD, scene, life, navigation, hologram, atmosphere,
  drones, audio and lifecycle in their owned files. Do not merge renderer
  dependencies or data polling into the Desktop shell.

## Verification

- Node: `node scripts/build-system-world.js --check` after every change to a `sysworld` module, then the module tests
  `node scripts/test-system-world-<name>.mjs` (for example `-traffic`, `-voice`, `-lobby-contract`, `-budget`).
  The new areas have their own checks: `-visit`, `-voyage` (boat physics), `-isles` (island places against
  `isles_land.py`), `-stops`, `-place-sound`, `-terminal-pages`, `-arcade`, `-regatta`, `-coral` and `-phone`
  (telephone line and tones).
- Go: `go test ./ui -run "(?i)(sysworld|system.?world)"`.
- Browser (headless Chrome with a GPU): `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_SYSTEM_WORLD_MATRIX=1 go test ./ui
  -run '^TestDesktopAuroraBrowser$'`. Add one of `AURAGO_SYSTEM_WORLD_EXPANSION`, `LIVING`, `MODELS`, `MOTION`,
  `STRESS`, `FIRST`, `JITTER` or `AUDIO` set to `1` for the matching group in `ui/desktop_sysworld_city_browser_test.go`.
- Survey: `node scripts/system-world-survey.mjs --out <dir> [--only a,b] [--tier low|medium|high|ultra] [--timing]
  [--inventory] [--still]`. One run at a time. Feed states in a scene with `city.setData`, not `city.update` (the time step). Scene names are in `scripts/system-world-survey.scenes.json`.
- Frame budget: `node scripts/system-world-picture-checks.mjs budget-check --budget scripts/system-world-budget.json
  --reports <dir,dir>` over survey `--timing` reports. `scripts/test-system-world-budget.mjs` checks the file groups.
- `go test ./ui/ -run TestDesktopSysworldHudUptimeI18n`
- `go test ./ui/ -run TestDesktopSysworldHudMoneyI18n`
- `go test ./ui/ -run TestDesktopSysworldSuccessRateI18n`
- `go test ./ui/ -run TestDesktopSysworldPanelIdI18n`

## Child DOX Index

None.
