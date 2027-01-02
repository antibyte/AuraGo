# Voxel Territory

## Purpose

Own the desktop team FPS, its shared simulation and the standalone multiplayer client. Preserve a period atmosphere with original characters,
levels and audiovisual material. Keep authored detail visible at first-person distance.

## Ownership

- The sibling `voxel-territory.js` owns the lazy `window.VoxelTerritoryApp` window adapter. This folder owns simulation,
  rendering, controls, sound, persistence and play tests. Keep the desktop runtime and
  resources local. Only an explicit Multiplayer action opens the standalone game.
- The sibling window adapter owns asynchronous loading, retry and cancellation per window.
  The desktop and Sites demo open the chosen official lobby only after a region click.
  Pin Germany to `https://auragobot.de` and Dallas to `https://us.auragobot.de`.
  Standalone uses `location.origin` as `ctx.multiplayerServer` and changes sites on
  region switch. OpenGame starts with Germany and switches in place without navigation.
  Pause the menu flyover in a connected lobby so cold rendering cannot block
  server discovery or profile requests. Keep the offline region picker animated.
  Other standalone hosts keep their single local server. Offline play never contacts either region.
  Profiles, ranks, XP and recovery codes are local to each server. Lock the region
  while saving credentials and until the player acknowledges the new recovery code.
  Allow only the specific game origin in addition to the standalone host. Keep
  AuraGo sessions out of game requests.
  `online-menu.js` owns registration, recovery and team chat. `online-profile.js` holds
  the signing key in IndexedDB. Never log keys, tickets, recovery codes or messages.
  Keep a single Back control for both clicks and Escape. From recovery with
  an existing profile, return to team selection before the main menu.
  `online-connect.js` handles WebTransport and WebSocket fallback. `online-play.js` runs in
  the worker and owns reconnect, timing, input replay and seat changes. `online-state.js`
  rebuilds collision data and predicts local movement. `online-wire.js` specifies the
  shared inputs, acknowledged pose deltas and ordered region delivery.
  The sibling `voxel-territory-server` repository owns admission, authoritative play,
  filtered replication, persistence and the standalone web host.
  Use `worldSteps` for staged map creation and `makeWorld` for immediate builds.
  Both must produce identical colliders, ladder links and routing on all seven maps.
  Recheck cached sight blockers against current geometry for every new ray.
  Explain the selected role above its kit in one or two localised sentences.
  `game.js` owns the lifecycle from menu to results and cleanup.
  Reserve the next frame before drawing so a single failed effect cannot
  stop the menu flight when leaving a match. Cancel it on disposal.
  Stop the match at the whistle. `outro.js` moves only presentation copies near the
  final objective or decisive elimination. Keep the closing shot in colour, the
  winner's pennant and compact results at the foot of the screen and the camera
  still under reduced motion. Keep antibyte in the AuraGo contributor credits.
- `maps.js` keeps the seven site IDs stable for checkpoints and geometry. Use
  `mapTitle(index, tr)` from `panels.js` for the menu, resume, film titles and
  results. Resolve `mapName0`–`mapName6` by site ID in the selected UI language,
  even for shared arena reels and English narration. Localize both chapter
  titles and their navigation labels through the same dictionary. Use
  `missions()` and `nextMission()` for the two itineraries. Frostpass is second in
  Sandsturm and Salzpfanne closes Winterlinie. Selecting a mission keeps the
  chosen format. In Campaign, deploy or spectate from that mission and advance
  after either outcome. Show the next site over the closing flight. Allow
  time for the result call and 15-second score in the countdown. Allow
  immediate advance or return to the menu. Count only
  active foreground time and stop at the chapter boundary. Spectators advance
  independently of the player's saved campaign and statistics.
  `world.js` owns collision, sight lines,
  floors and shared route costs. `landscape.js` supplies shared structure boxes, slopes and ladders.
  Keep one exterior ladder on each of the two tall houses per map. Share the
  corner, top landing and opening between bot navigation, collision, the map
  and `landview.js`. `rungs.js` supplies both the mesh builders and the climbing
  snapshot with rung positions, rail widths and return grips. Face climbers
  toward the rungs in both directions. Keep a palm planted through each arm transfer
  and slide the hands onto the return grips at roof and well exits.
  Share the torso lean and two-link reach in world and first-person views.
  Keep the upper arms connected to the cuffs and gloves through the full climb.
  Share the 1.55 m/s ascent, 1.8 m/s descent and 2.1 m/s rim crossing between
  player and bots, including well shafts.
  `ladder-damage.js` severs exterior rails where brackets or the landing fail.
  Give each shaft, bridge and tower ladder its own stable tag in `world.rungSets`.
  Retire severed routes, pending crossings and paused grips with their meshes.
  Remove the route and map marker, release climbers to gravity and keep
  surviving hardware attached. A new match or leg restores the whole ladder.
  Release rung reservations on incapacitation so a revival cannot resume mid-climb.
  `passages.js` defines the Hafenfeuer crypt and Gießerei 7 service maze.
  `tunnel-defense.js` temporarily supersedes travel on personal enemy contact
  inside either gallery or the Frostpass bores. Keep the pending waypoint.
  Search connected cells for hard cover and a firing step, otherwise pull
  aside and crouch. Keep tank escorts within reach of the hull. Only renewed
  sight extends the 4.2 second hold. Release a visibly downed target after
  0.45 seconds and resume the saved trip when the passage is clear. Keep
  ordinary sight, disguise, fire discipline and emergency evacuation checks.
  Align both stair rails with the tunnel lining through the full pavement
  depth. Test both edges in each direction standing, crouched and prone
  at player and bot rates without jumping.
  Keep the openings in the pavement and sight slab identical. Connect separate
  route layers only at the two landings. `underground.js` draws wells, stairs,
  vaults and local lighting. Keep street and tunnel lamps independent while
  crossing a landing. Hold flames still in reduced motion. The map and free
  camera share the passage plan.
  Keep the sacrificial lining and solid backing in `passages.js` aligned with
  the stepped recesses in `erosion.js`. Only the owning solid can cut a buried
  wall footing. Retain the walking plane, roof and separation from the street.
  Share the masonry soot texture with the vault shader. Remove broken light
  sources on cut replay, including cuts made while the tunnel was hidden.
  `street.js` places parked vehicles and props with their collision boxes. `streetview.js`
  tags the meshes with their assembly owner. `object-damage.js` resolves exposed
  parts, cumulative damage and material strength for parked vehicles and wood props.
  Use surviving vehicle and street-cover boxes for both side collision and landings in
  `terrace`. Match the 0.34 m boot radius in movement and online prediction.
  At a cut walkway, land on the highest surviving layer under either boot.
  Remove projecting planks with the upper slab face and hanging fittings
  with the underside, including for cuts ending flush with either face.
  Keep the adjoining stair slope and point queries independent of this radius.
  `landview.js` draws structures, reversible break states and team flags.
  `verges.js` defines worn ground along travelled paths. Its shared grid supplies
  paving colour, vegetation, the map layer and soft-ground checks in the simulation.
  `convoy.js` shares wagon and tank geometry between rendering and world queries.
  Keep moving loads out of static route fields. Sweep actors against the rotated
  footprint and separate them again as the vehicle moves or parks. Resolve
  pushes before counting footsteps and check room to rise before revival. `squad.js`
  follows short local detours without invalidating the shared street graph.
  Drive the two track loops in `frostview.js` from cumulative travel and turn
  across both legs. The lower run stays stationary against the road.
  `frostpass.js` defines the graded mountain bores, crosscut, snow contours,
  depot walls, gate and reservoirs. Keep the 43 m approach from the east portal
  to the gate and its 2.4 m descent. The right spur supports a prone lookout
  and a rear foot route. `frostview.js` draws the pass and tank. Share geometry with
  navigation, shots and the command map. Keep both bores connected. Only the tank
  breaches the main gate. Open it at setup for elimination modes.
  Before the breach, deploy one engineer and one gunner per eight defenders
  inside. Players can choose the depot or the forward position. `depot.js`
  reserves the balcony gun for a bot until a friendly player approaches.
  Tunnel combat and evacuation take priority. Give defenders and actively
  disguised scouts the side door route. Keep its threshold out of public paths,
  even on a rebuild. The sliding leaf blocks movement and shots at its actual
  height. Hold it open for two seconds, delay closure while occupied and
  play one positional mechanical cue per stroke.
  Keep the northern saddle clear of decorative rock. The attackers' west ladder
  uses the shared grips and damage log. Drop its route edge on a break and
  leave the stepped valley descent usable. The inner depot stair turns onto
  a six-metre firing walk above the approach. Keep the end balcony open
  underneath, including after the drums explode. Its parapet and stair rails
  stay inside the perimeter and must leave the gate and tank route free.
  `snowman.js` draws the breakable prop at the edge of Frostpass. Use the same
  break ID for collision and rubble. Snow does not ignite.
  `escort.js` carries hull integrity between route legs. Require a living attacker
  within 4.5 m and unobstructed contact for movement. Opposing launchers and
  mortars deal proximity damage. Each live enemy mine under the oriented hull
  detonates once and removes 20% of maximum integrity. Require an attacking
  engineer to repair a disabled tank.
  Park the hull at the gate and use a disarmable charge for the final objective.
  Keep escort, repair and demolition available in bot-only matches and both stopwatch legs.
  Share `vehicleAccess` between wagon and tank repairs and the local prompt. Keep
  wagon escort range (4.5 m) distinct from service range (3 m). Route engineers
  to a reachable side and send escorts back to an unattended vehicle.
  `erosion.js` owns shared facade openings, per-pane damage and solid subtraction.
  Index breakable boxes at creation, including rubble. Expand their sector bounds
  by the largest blast radius and preserve the original wall order. Hill cuts share
  half-metre rows along Z. Check exact bounds and opening ticks before accepting a ray.
  `physics.js` dispatches complete navigation fields, support searches and joint
  constraint passes to the embedded Rust module in `physics-data.js`. Keep a
  JavaScript equivalent for blocked WebAssembly or oversized inputs. Cache
  the graph by `w.links` identity and copy results out of shared work areas.
  Damage replaces solid lists or retires colliders. Refresh affected tiles
  and neighbours synchronously on both layers. Keep up to 64 recently used
  fields while routes are unchanged. On local edits patch the resident WASM
  graph only when the old identity matches. Retire a cached field if it loses
  a shortest-path edge or gains a shortcut. Rebuild fully on gate and ladder changes.
  `voxel-failure.js` wakes cut solids and adjoining supports in edit order.
  Paving cuts also wake crates and street assemblies. Pin their base cells to
  surviving ground only. Check mesh overhangs across batches in `excavation.js`.
  Allow mortar tolerance on one axis only. Anchor a surviving solid where
  the other two axes overlap, never across an edge, corner or earlier cut.
  Keep intact geometry asleep. Rasterize one member or street assembly at a
  time at 1/8 m pitch. `lattice.js` and the WASM kernel share six face bonds,
  integer load splitting, compression and bending limits, and a second
  connectivity pass. Preserve exact outside faces of detached thin solids.
  If a second load pass continues a roof or floor crack, release affected
  half-metre panels together. Preserve holes and anchored cells.
  Coalesce failed cells into replayable solid or assembly cuts. Small chips
  use a quiet spall event. Group large moving sections to bound contact work.
  `bearing-load.js` integrates remaining material mass and compression at the
  weakest sections of buildings and landmarks. Furniture adds weight but
  cannot hold a floor up. Recheck the load after structural edits.
  `storeys.js` checks compression above each damaged upper course and groups
  falling material by contact patch. Resolve at most four secondary fractures
  per fall, on surviving decks and only after the contributing blocks arrive.
  `stability.js` owns the support graph, load estimates and retirement of buildings,
  towers, raised walkways, gate assemblies and landmarks. `collapse.js` schedules
  partial and full failures, breaks adjoining windows and places solid cover
  at ground contact. `falling-blocks.js` shares debris motion with the view
  and resolves swept contacts with actors in the simulation. Skip undersized
  chips before tracing in the worker. Charge only the strongest impact per
  wave and life, topping up earlier damage without repeating a contact cue.
  Raised walkways need a connected load path from the high end of the stair
  through the planks to both grounded uprights. Neither rails nor ladders
  bear weight. Recheck lost footing after pavement edits. Use the same
  owner IDs for collision, rendering and cut replay in `world.js` and `scenery.js`.
  Count bullet contacts per standing trunk. Keep its core solid until hit ten.
  A direct launcher or mortar impact fells it immediately.
  `timber.js` records a seeded break height and the fall curve, then emits
  the solid stump and cuttable logs. `tree-view.js` pivots the original trunk
  and crown together. At first contact keep the cuttable logs and canopy
  on the same damped rebound, with less lift in snow. Keep collision and
  landing sounds on the first contact. Reset to the rest pose on late
  replay or reduced motion. Leave roots in place and settle overlapping boughs
  against current pavement heights. Recheck underbrush, branches and rubble
  after paving cuts. Resolve new pile heights identically on live and replayed cuts.
  `fallen-foliage.js` projects the same seeded branches for sight and display.
  Test sight against landed boughs, replay cuts and keep bullet paths independent.
  `millrace.js` animates the inlet, current and foam with the mill wheel.
  Keep landmark panes on translucent glass with a warm white backing.
  `projectile-view.js` draws world-space launcher bodies and short exhaust trails.
  Keep first-person parallax local to the view and preserve the worker trajectory.
  `falling-blocks.js` shares the load offset, release wave and landing paths
  between worker and view. Group ground contacts by mass for cuttable cover.
  `collapse-view.js` draws the falling material, impact dust and rubble.
  Reserve a separate capture budget for airstrike breaches in `excavation.js`.
  Apply outward velocity before landing tests and keep concurrent falls alive
  through impact, even when craters and multiple spalls arrive in one frame.
  Prioritize heavy sections before the capture limit and share the draw pool
  across concurrent failures so small details never displace whole facades.
  `excavation.js` rebuilds affected mesh pieces. `trim-support.js` checks
  attachments to surviving solids after partial cuts. Keep the hardware, fabric
  and trim of each wall fitting on one masonry pin. Replay panel loss from the
  broken-ID list even when the cut log is unchanged. Place loose stones on
  a real course or the ground. Recheck ground connectivity on each cut pile.
  Keep the pile registered across earlier paving cuts. An absent solids list
  means the core is intact. An empty list releases every remaining slat.
  `inscriptions.js` places posters, newspapers, paintings and enamel signs. `paintings.js` generates the six landscape studies.
  `rooms.js` places furniture, solid volumes and wall art. Use the actual window
  bays for wall fittings. `interior.js` fits kitchen racks, tools and route
  boards on free returns or upper centre piers. Keep each fitting on a
  single masonry pin, away from window openings and landings. `civilian.js`
  places two static civilian casualties per site in the room batches, outside
  the roster and aid logic. `yard.js` owns the two sheds and two privies per
  map. Keep `yard-view.js` aligned with their destructible board assemblies,
  including the walkable doors and side openings.
  On Hafenfeuer, `cathedral.js` supplies the nave, window panels and belfry to both
  worlds. `cathedral-view.js` draws its masonry and furnishings. `stained-glass.js`
  supplies the rose and lancets to the same cuttable print layer as the town.
  Keep the upper belfry strips opalescent white and the stained glass coloured.
  Keep both crossing aisles clear. Register the east belfry as an extra structure
  with one continuous interior ladder, an open hatch and a solid dismount.
  `furnishings.js` renders the pieces in the existing cuttable batches. Keep the four
  entries, supplies, ladders and routes from the landings to all windows clear.
  `aftermath.js` draws shards and sparks. `scars.js` binds dark hit patterns
  to surviving faces in `excavation.js` or to the moving gate's local slats.
  `soot.js` shares a single occlusion-tested stain field with paper and enamel.
  Masonry owns its texture. Share one 1.2 ms soft budget across blast rows per
  frame. Resume pending rows across graphics changes and clear them with
  the stains for a new leg or match.
  `wounds.js` binds small blood trails to actual figure quads. Limit them to
  two per actor, follow the posed part, clear on healing or respawn and hide
  the first-person model's marks. With reduced motion omit the moving bead
  and retain the spreading stain.
  `retention.js` tests bounds against the active camera after zoom and pose.
  Keep retired bodies, old stains, empty timed-out pouches, settled small
  stones and surface scars in view. Reject airborne poses at retirement,
  even on the first frame of a cut. Recheck support after cuts, recycle
  off screen and reset between rounds. Keep retained visuals out of AI,
  physics and pickups. Revivals and real interactions take effect immediately.
  `impact.js` places droplets and blood pools. Trace debris from the materials
  and pieces recorded by `excavation.js` in fixed 120 ms chords. Stagger
  lookahead across a shower and retain contact cursors across tier changes.
  `detour.js` resolves obstructed feet and routes stalled walkers from their
  actual position. Use intact ladders or supported positions on an isolated
  upper level. Respect deliberate holds, work, enemy mines and prone orders.
  Detect short loops as well as stationary bots on damaged streets. Share
  failed approaches only with nearby teammates for eight seconds. Keep the
  bypass field separate from ordinary routes and respect depot access. Test
  half-metre steps against the crater surface, keep the escape route over a
  single descending course and release it on a real fall or stage change.
  `demolition.js` assigns an engineer to an occupied enemy vantage point
  from recent team sightings. A nearby enemy group can justify denying a
  platform with a clear firing lane onto the objective. Share firing positions
  with `vantage.js`. Require a reachable interior footing, teammates clear
  and seven seconds of work. Reserve charge through the final approach
  and late game on demolition missions. Only depot plants trigger radio.
  `loadout.js` defines inventory and reload rules. Resupply reloads an empty
  selected firearm. Show rounds loaded / magazine size and a separate +reserve
  in `signals.js`, including for sidearms and followed players.
  At two soldier stars (50 soldier XP) replace slot 5 with the flamethrower except in
  launcher-only play. `flamethrower.js` traces an eight-metre stream at 30 Hz,
  checks each victim's cover and applies 30% of max HP per second before protection.
  Suppress duplicate surface burns. A tank lasts eight seconds, a pack adds a third.
  Keep `flame-stream.js`, the positional jet loop and the HUD on the same snapshot.
  Bind both `flame-shader.js` paths to the animated muzzle and clipped endpoint.
  Share the map turbulence texture, use idle blast lights only, and let cosmetic
  smoke rise and fade in a bounded pool without affecting bot vision. Verify
  both quality levels in `test-voxel-territory-rendering.mjs` and inspect the
  first-person and spectator views in WebGL and WebGPU.
  Clear the burnt outfit on spawn and keep burn cries separate from wounded speech.
  `devices.js` owns the match-local effects,
  queued crate breaks and drum chains, team marks and the player-filtered view of equipment. `vantage.js` selects bot observation points.
  `tactics.js` chooses bot equipment and shares medic boosts with player controls.
  Aim before firing so the actual throw follows the trajectory checked for allies.
  `scouting.js` owns uniform eligibility, uninterrupted interaction, identity
  changes and exposure. Use the same rules in the HUD, player actions and AI.
  `heat.js` simulates exposure, debris fires and avoidance independently of the GPU.
  `match.js` owns the match clock, formats, objectives and seeded state.
  Compare attack wins on the same seeds after changes to weapon timing.
  Tune site-specific objective progress in `objectiveTick` independently of
  round length and class action durations.
  `rules.js` owns health, hit zones, casualties, skill tracks and scoring.
  `fieldwork.js` owns class action durations, target locks and progress snapshots.
  Include the patient ID only during syringe work. Keep one active medic per
  patient until interruption. A route reservation cannot block immediate aid.
  Allow room for both bowed torsos when treating adjacent patients.
  Use the posed chest for the medic's stance, gaze
  and hands, falling back to the casualty position for a hidden rig. Keep
  the turn and forward weight shift on the pose clock. Follow the patient's
  position in the spectator camera only, preserving player aim.
  `airstrike.js` owns binocular marking and aircraft and payload simulation.
  Once `requestFlight` succeeds, `devices.js` emits one team radio warning
  attributed to the caller. Queue it even behind a long HQ order.
  `flyover.js` renders those snapshots on both backends. Match its high-altitude
  fog transition to `gpu-compose.js` so descending objects blend into street mist.
  Keep distant patrols on a separate match-time schedule. Pool at most two
  unarmed planes, without tactical events, map symbols or AI randomness.
  Under reduced motion slow their crossing and omit banking and propeller spin.
  `supplies.js` owns racks, packs, revives and radio posts. Match the first-aid
  prompt to the same reach and occlusion checks as Use. Hide each depleted rack
  slot and its supply symbol until it refills. After a crater, test the full
  base against the paving cut index. Move both rack slots to clear level
  ground 2.5–6 m away without resetting stock. Remove the station for
  the round if no site fits. Draw cabinets and symbols from the same
  pack snapshots used for pickups, bot decisions and maps. `squad.js`
  owns utility decisions, sighting selection and movement. `perception.js`
  checks the view cone and listens for ground contacts. `pain.js` schedules
  seeded cries, chooses one available listener and manages its approach.
  `evacuation.js` evaluates immediate exits from a structural failure on
  the current floor. For confirmed friendly airstrikes, route exposed bots
  out of the 25 m warning area to reachable cells at least 30 m from all
  active friendly marks. Use the aim points only. Prioritize local grenade
  and collapse escapes, preserve ladder crossings and protected tunnels,
  and release the order after the last impact. Reuse exits per street graph.
  `teamplay.js` chooses short paths to cover and assigns
  sentries. `groups.js` owns pair and trio membership, movement turns and
  short-lived route preferences around teammates and recent casualties.
  Measure their falloff in metres (2.6 and 18 respectively). Bind sabotage
  reports and active reservations to the reported actors' lives.
  `flank.js` groups sightings of a held position and assigns a covered observer
  and a runner. It shares the ordered tunnel waypoints with the regular runner.
  `worker.js` schedules the simulation. Keep at most one unacknowledged snapshot.
  Stop stepping at 80 queued events while waiting. Flush pending updates on
  acknowledgement even after pause or victory. Keep tap edges across intervals.
  Keep the film skippable on audio failure and return to the menu on worker
  startup failure. Release map caches on close and destroy each GPU device once.
  `game.js` requests unadjusted pointer lock with an ordinary lock fallback.
  Remember unsupported raw input for this game instance, including refusals
  during the intro. A hands-free map change needs the ordinary lock directly.
  If both are unavailable, keep a local spectator running and accept mouse
  motion only over the visible active canvas. Players still pause on failure.
  `player-input.js` filters isolated mouse jumps before combining device
  samples. Count each movement once. Timestamp look, key, trigger and slot
  changes on the shared window/worker timeline and consume them at their
  fixed-step boundaries. Preserve releases across stalls, discard old turns
  and clear pending controls on pause, match start and leg changes.
  `simulation-clock.js` bounds participants to six fixed steps beyond the last
  presented tick for this leg. Receipt only frees the queue. Drop excess
  wall time during a display stall, flush pending poses at the cap and leave
  spectator matches independent of presentation.
- `scene.js`, `scenery.js` and `units.js` draw the world and animated figures.
  Keep the inset glove and staggered end caps clear of the sleeve planes,
  preserving palm targets and the shared wrist pivot.
  `muzzle.js` draws short flashes, light and fading wisps from new shot and launch
  events, anchored to the active mesh in either view. For grouped weapons
  use the opaque receiver, never the pivot or glass. Skip a missing barrel.
  Clear effects on reset and
  reduced motion. Keep the visual follow-through separate from the selected slot.
  `motion.js` derives gait, weight transfer, breathing and contact timing from
  each interpolated pose. `footwork.js` plants the boots in world space and
  solves the legs against the local floor. `units.js` blends support changes
  and drives third-person joints and first-person hands.
  `bullet-response.js` sweeps surviving players and bots a few centimetres along
  the shot ray at 120 Hz. Keep mounted and climbing characters anchored.
  `hit-reaction.js` drives the struck side of the rig and a short view twitch
  with a shared 1.1 visual multiplier independent of the physics shove.
  Leave actual aim untouched and suppress both animations in reduced motion.
  `fallen-contact.js` shares fall direction and wall clearance with the rig.
  `wound-fall.js` picks the original fall, a drop to both knees, two bent
  steps or a free collapse once per upright bullet casualty. Seed it outside
  the match random stream. Require level clearance for forward poses and
  preserve the rescue point, revival deadline and priority of ledge and
  blast physics. Sample planted feet and hand off to the solver at the
  recorded time. With reduced motion the ordinary pose can settle unaided.
  Trace bullets against the moving chest and low volumes along the body,
  including prone and crawling poses. Stop at nearer cover or actors.
  `recovery.js` adds a 250 ms
  upper-body flinch per downed hit, including the final one. Leave support
  contacts, score, revive timing and reduced motion unaffected. Layer
  breathing and four help gestures onto resting, revivable bodies. Vary timing
  with identity, rest tick and cycle. Let a tired arm drop before the head and
  shoulders settle. Preserve the last rest tick on support loss. On revival
  or recovery from a knockdown,
  capture the visible pose and use the shared leg solver for four staggered
  rises. Keep these poses out of the physical state and reduced motion.
  `crawl.js` moves a revivable casualty at most once per injury on a clear,
  level route away from the impact. Test both bodies' oriented footprints on
  the same level. While pinned, retry at half-second intervals before starting.
  If contact interrupts a gait, stop travel and release the pose normally.
  Skip the attempt within 18 m of the tank
  during an escort. Stop for aid, blocked ground or a new impulse without
  changing casualty deadlines. `overrun.js` checks both moving Frostpass
  belts against grounded casualties using the dimensions shared with the mesh.
  End a revival window once, leave existing respawn deadlines intact and
  play a positional scream only for a living casualty. Keep the track mark
  on the terrain and suppress the spray with reduced motion.
  `crawl-pace.js` shares timing
  and distance with the camera and `crawl-pose.js`. Plant hands and knees in
  the four gaits, then return the last visible pose to the joint simulation.
  `playback.js` samples the bots' staggered 30 Hz poses and selects the respawn camera.
  `observer.js` owns the independent free-flight camera and bot selection for Spectate.
  `flight.js` keeps free flight clear of live terrain cuts, rock and the rendered
  skyline. Register alpine overhangs with the terrain mesh. Leave walls permeable,
  preserve both tunnel levels and slide at cliffs without moving the followed bot.
  `graphics.js` owns the per-window 50 FPS controller. `lighting.js` projects light
  through static voxels and tests local lights against walls. `radiance.js`
  bakes colour, coverage and emissive windows
  at half the grid resolution per axis. Apply new openings to that volume on
  the same snapshot as the mesh cuts. `postprocess.js` owns WebGL 2 HDR targets,
  cone tracing, depth effects and compositing.
  `fixture-grid.js` lists the fixed lamps reaching each 8 m cell for classic
  WebGPU and WebGL 2. Choose lights at the surface, never by distance to
  the camera. Keep the two layers and palette offsets identical in GLSL and
  WGSL. Upload again only on scene rebuild or fixture loss.
  `lamp-damage.js` links breakable electric lights to their rendered glass.
  Use the finite shot segment or an exposed blast within 3 m. Remove
  point light, emissive geometry and indirect glow together. Persist broken
  lenses across quality changes without repeating the sound or shards.
  At a structural edit, check the affected building once. Cut a floor's
  circuit at 12% structural volume loss on that floor and at least 4% overall.
  At 18% overall cut the main supply. Reconstruct outages from surviving solids
  on replay. The cathedral's upper circuit feeds the candle meshes, both
  chandelier lights and the eight shootable sconces. Keep decorative
  emitters out of the shot test. Cool intact panes and fittings without shattering them. Retain
  fire, daylight and unrelated lights. Upload tint changes on both backends.
- Save `smoothing` and `comic` independently, both off by default. In `screen.js`
  smooth first, then print, after hands and smoke but outside temporal history
  and before the HTML interface. Release unused targets on change or shutdown.
  `smoothing.js` follows local edges without softening flat fills, glints or
  thin lines. Read the resolved WebGL back buffer to retain browser MSAA.
  In `comic.js` keep original RGB ratios. Darken with neutral ink, screen-locked
  halftone and hatching. Preserve bright snow and dark silhouettes. Both effects
  work with classic WebGL 2, WebGPU and fixed RT4.
- `wind.js` keeps occasional weather-specific
  drifts on exposed ground, out of tunnels and off under reduced motion.
  Render gusts as shallow, translucent turbulent volumes. Share the smoke
  field in WebGL and send one kind-5 ellipsoid per wisp with RGB tint in
  the WebGPU cloud parameters. Keep weather separate from smoke occlusion.
- `webgpu.js` requests a hardware adapter, validates pipelines and submits frames.
  `gpu-batches.js` packs Three.js geometry, uploads changed indices for both shadow
  and colour passes, and collects lights and volumes. `gpu-targets.js` owns texture
  lifetimes and history. `texture-region.js` coalesces half-open texture bounds
  for native ground, soot and radiance uploads. New devices, resets and missed
  edits require a full copy. Preserve WebGL texture updates. Reuse draw records
  only after submission and copy instance matrices directly only for an identity
  world transform. Skip stable transforms only on continuously visible
  branches with unchanged ancestry. Pack the active unindexed vertex range.
  Sort alpha surfaces and surviving window boxes back to front within each
  render order. Keep cutouts, additive draws and volumetric effects separate.
  Test camera and sun bounds independently. Skip shadow-only work when
  the current pass graph omits the sun map. Use local box bounds directly
  only on untransformed static batches. Enclose the full movement of foam.
  `gpu-pipelines.js` owns bindings and classic render/compute layouts.
  At first upload, generate up to two mip levels per WebGPU sRGB print
  atlas. Reuse them across resizes. Keep 4× anisotropy local to prints
  and independent of display-space smoothing. Compute UV gradients before
  discards in classic, RT4 and pane passes. Keep lead relief and projected
  light at full resolution.
  Filter paving joints with the local pixel footprint before they become
  subpixel stripes. Limit extra stone grain samples to High and Ultra.
  Leave paving variation in the shader. Thin raised patches cast broken
  shadow lines at grazing angles. Preserve the random sequence for verges.
  Classic High and Ultra use four bilinear comparisons for sun shadows.
  Scale normal bias with the sun projection and texel size. Use the true
  face for shadow lookup and the rounded shading normal for direct light.
  Only finished, untextured Batch boxes repurpose normal.w and the UV pair
  for the one-based face axis and signed millimetre spans biased by 32768.
  Preserve the same corner order after cuts and the original vertex stride.
  Classic WebGPU High and Ultra extract HDR highlights before averaging
  each 4×4 block. Blur at quarter width and height, then composite before
  smoke. Round target sizes up and keep partial edge blocks aligned.
  Low and Medium need no glow targets. RT4 retains its own glow.
  `webgpu.js` prepares the optional `gpu-ultra.js` pipelines once per device
  on demand. Keep a cold device selectable (`rayAvailable`) and report
  compiled shaders separately (`rayReady`).
  Keep the classic WGSL in `gpu-common.js`, `gpu-surfaces.js`, `gpu-mist.js`,
  `gpu-rays.js` and `gpu-compose.js`. The ray-traced WGSL lives in the modules
  listed under Ray tracing. Share scene data, event clocks, cuts and the light
  bake across backends. Keep the WebGPU path independent of a WebGL context.
  Batch identical opaque uniform pieces by geometry for both colour and shadow
  passes. `webgl-units.js` restores the animated hierarchy after each WebGL draw.
  Cull with Three.js matrices. Convert camera and hand depth to reverse Z
  before the float32 upload. Both clear to zero and use greater-or-equal.
  The orthographic sun map retains forward depth. Match depth reconstruction,
  ray comparisons, sprites and sky tests to their respective projection.
  Use a shared plane equation on flat voxel faces and keep grain in part space.
  `surface-materials.js` owns the finish IDs, palette, grain axes and kit slots.
  Preserve the source finish through damage. Expose bright steel only on new
  cut faces. Keep one unnormalised byte per vertex in `vtSurface` and pack
  it into tint.w on WebGPU. Opacity stays on the instance. Keep the 24-byte
  stride and shared batches. Match the WebGPU light response in `surface-light.js`
  for WebGL, including the tunnel and first-person pass. Local highlights
  must not increase the reflection tracing mask. Share the gunmetal and
  polished blade highlights across both backends. Keep blued barrels and
  receivers nearly black. Override shared palette slots only on weapons.
  `rifle-optics.js` seats translucent blue glass inside the hollow scout
  optic. Keep the glass on the weapon pivot outside opaque instancing and
  blend the first-person pass. Tag wound drops and blood
  pools explicitly so other red surfaces and debris stay dry.
  The WebGPU depth prepass reuses opaque draw ranges and skips cutouts and
  glass. Keep the conservative reverse-Z margin for both faces. Use corrected
  main-pass depth for all subsequent effects.
  `vegetation.js` supplies Ultra foliage. `plumes.js` supplies fire, smoke and dust
  volumes on every tier, including the overhead spectator view. WebGL integrates them
  in `plumes.js`. WebGPU integrates them in `gpu-mist.js`, or in `gpu-smoke.js` on the
  ray-traced level. Both share the rising smoke and sustained flame fields in
  `gpu-plumes.js`. For blasts and debris fires, `gpu-batches.js` packs the fuel
  flag into `params.w` for cooling and soot. Jets reserve the same slot for time.
  `smoke.js` draws depth-tested grenade volumes and shares its turbulence texture.
  Keep blast centres and extents aligned with bot visibility via `heat.js`. Preserve
  transmittance in HDR alpha so hidden edges stay hidden after compositing.
  `aftermath.js` reserves two local blast lights (four at high detail).
  Give airstrikes a longer light tail, low dust front and rising hot jets
  within the existing plume pool. Keep their extra gain before the limiter.
  Prioritize active flashes in the WebGPU lamp list. Share the strongest
  outdoor airstrike bounce across both renderers, suppress it in reduced
  motion and reset the pool on replay, expiry or return to the menu.
  `district.js` and `landmarks.js` supply original procedural street furniture,
  trade signs, distant ridges and site models. Keep every decorative ridge box
  outside the perimeter walls in both detail levels, including at the corners.
  `rooftops.js` seats equipment
  on intact roofs in the building's cuttable batch. Only chimney fittings
  belong on playable roofs. Keep the rooftop crossing and ladder exit clear.
  `outskirts.js` extends the scenery beyond the playable perimeter in the
  same spatial batches. Keep these distant silhouettes outside the damage
  grid and independent of the map and match random streams.
  Its `glow` parameter takes the lit portholes, windows and lamps.
  `mood.js` holds the zenith, haze, clouds, sun and colour print of each map.
  The classic WebGPU path reads it through `Frame.mood` in `gpu-common.js`,
  WebGL 2 through the sky dome and the grading pass. Keep both skies alike.
  The print must not darken the shadows in which soldiers stand: compare the
  10th and 30th brightness percentile of the same view before and after.
  `dressing.js` adds the small things on walls, wires and the waterfront. They
  are drawn only and never collide, so bots, balance and the multiplayer
  version stay as they are. Keep them within 0.35 m of a wall, above 3.5 m or
  outside the playing area, and clear of openings, ladders and door signs.
  Bind wall pieces with `land.frame` and garlands with `land.cable`, so they
  come down with their building. Use the private seed, never the town's.
  `birds.js` flies one instanced flock per map, off under reduced motion and
  below ground. Water dashes painted into the scenery are for WebGL 2 only.
  `traces.js` lays footprints, snow on the grass, leaves, manhole covers, chalk
  and roofing seams into the street and roof batches. Everything stays below
  4 cm or sits on a tuft, and only on open ground.
  `wildlife.js` scatters pecking flocks when somebody walks, shoots or blasts
  close by, and adds moths, fireflies and butterflies. `vapour.js` draws breath,
  spindrift, rain splashes and the lighthouse beam. Both read the snapshot of
  their window only and skip hidden actors, so they reveal nothing the picture
  does not show. They never write to the match and stop under reduced motion.
  Spindrift starts from the snowy ledges in `world.summits` and blows around
  the valley. Along the view a plume would shrink to a white ball in the sky.
  Unlit sprites glare in ray-traced frames, so dim them there. Judge such
  pictures only after about 70 frames: until then the classic path draws.
  `Batch` splits boxes along a 20 m grid. Build a small instanced model around
  10 in x and z, take its one mesh and translate the geometry back by 10.
  Around the origin it becomes four meshes, and the first is a loose quarter.
  Let the steps of a wing touch in height too, or it falls apart from the side.
  `ruins.js` owns facade damage,
  exposed roof framing and breach edges. `fires.js` draws window and debris fires,
  smoke, sparks and nearby firelight. A burned window has a dark recess.
  Keep all of its glow in the live fire so no bright panel survives a cut.
  `fall.js` samples the hit time and last movement from the match snapshot for
  articulated falls and camera descent. `pressure.js` moves the actor at
  120 Hz for throws, recovery and slides. Resolve cover before the blast
  changes geometry. A heavy effect carries a standing actor about 2 m at
  1 m separation, a grenade gives a short knockdown. End pressure at 10 m.
  Draw a survivor's 700–1500 ms rest at ground contact followed by a
  1.65–2.05 s rise. Synchronize control, clearance, pose and camera to that
  clock. A hand grenade kills exposed actors less than 1 m away, including
  the thrower and revivable casualties. Respect spawn protection and friendly
  fire settings. Slide grounded casualties less and never repeat kill credit or reset
  an existing respawn deadline.
  For an already lethal throw within 2.2 m with power ≥115 and travel ≥1.25 m,
  select immediate death and one separated part on a deterministic 30% roll.
  `fragment.js` animates a shared-kit copy outside the pose solver. Restore
  the joint on respawn or reduced motion and skip the additional spray.
  `ledge.js` checks facing, clearance, actual drop and remaining support for
  standing direct-hit casualties at upstairs sills and tower rails. Limit the
  seeded 43% roll to at most 10 HP after damage. `edge-pose.js` transfers
  load to the pelvis before freeing the shoulders. Carry the first-person eye
  above the rim before lowering it unless motion is reduced. Preserve the inside rescue
  point while caught, release on support loss and score landing damage once.
  `shove.js` uses the impulse bearing for forced falls over intact lips,
  independent of the victim's health and gaze. Check the nearest body,
  contact, spawn protection and friendly fire. Use `pressure.js` for free
  movement, recovery and landing credit. A shove deals no direct damage.
  Bots need a confirmed enemy within 1.65 m on high ground and an actual
  drop along the push. Respect escape, climbing and fieldwork priorities.
  `ragdoll.js` consumes launch or slide once and continues the initial pose
  with 17 weighted points plus loose equipment. `joint-limits.js` solves
  shoulder and hip swing, twist and bend planes in the moving torso frame
  at 60 Hz. Keep contact impulses independent of angular corrections.
  Project knees, elbows, boots and neck after blending. Keep the pelvis
  and legs still through help gestures and constrain the arm reach.
  In a prone call for help, vary overhead reaches and bent-arm signals
  by the deterministic gesture cycle. Sweep outside the shoulder and
  let the elbow extend last. Preserve the opposite supporting hand.
  `body-contact.js` orders casualties by fall time then ID. Use earlier
  bodies as support for later joints, even when hidden by the camera.
  Include temporary knockdowns. Sample rounded pads with the contacting joint
  radius and allow loaded limbs to slide off steep sides before sleeping.
  Sample the passive pose before gestures. Suppress breathing and help gestures
  for both sides of a loaded contact and fade them back after separation.
  Recheck support after movement, theft, removal and revival. Never write
  these poses into match positions. Choose a free hand for unpinned gestures.
  Once the trunk is supported on uneven ground or another soldier, settle
  the visible limb chains under gravity within the same joint limits. Check
  midpoints as well as tips and resume motion from the settled contacts.
  Prune limb trials only when the minimum possible energy already loses.
  Cache a sleeping skeleton before gesture overlays. Distant cuts can skip
  contact refresh, but lost supports, gate changes and whole structure
  removal still require checks. For a late view, replay at most two old,
  passive falls per snapshot and seat the others in their authored pose
  while waiting. Keep fresh hits and airborne reactions immediate.
  Queue impulses by match time,
  test occlusion per joint and discard the queue and body on revival.
  `dynamics.js` sweeps contact radii at 60 Hz. Respect street risers,
  bound passive joint motion and keep overlap corrections from adding energy.
  Keep loose gear outside the joint energy calculation. Wake resting bodies on
  floor or lateral support loss, gate changes affecting a joint or exposed
  impacts. Preserve the authored fall in reduced motion
  except when another body supports the joints.
  `tumbling.js` applies the same solver to at most 32 large fragments in the
  view after the initial impact. Keep crush damage, permanent rubble,
  hit detection and revival authoritative in the simulation.
  `panels.js` owns menus and HUD. `captions.js` selects the same translated
  take as the mixer. Keep up to three recent team radio calls with speaker names.
  Give nearby speech a separate centred subtitle and cancel it with the voice.
  `team-tags.js` gives medics a mint cross at or below half maximum HP and a red
  revival badge during the rescue window. Show the real team's medic and
  ammo calls with radio waves from transmission start until receipt, life
  change or log expiry. Prioritize visible patients over ordinary names,
  preserve uniform badges and keep neutral free flight clear. Share the
  same signals with `compass.js` before sight culling. Keep the badges
  upright on the viewer's map layer, with bearings for distant requests.
  For a medic, group revivable allies beyond 10 m within a 4 m diameter
  on one level. Show the count below the cross, counting only visible
  members overhead and the full group on the compass. Keep nearer patients,
  active soldiers and ammunition requests separate.
  Keep captions available with muted audio. `insignia.js` draws the stencil
  title and class badges. `newsreel.js` supplies the film grain, a twelve-frame
  print wear atlas shared by lobby and briefing, and one looping
  aerial path per site. `briefing.js` times five shots per map and language
  against the narration. `film-squad.js` stages actors without advancing
  the match. `film-print.js` draws localized titles and objective marks.
  Only subtitle a film when the selected base language differs from the voice.
  Time translated `filmLine` cues against narration pauses adjusted for playback
  speed. Use the actual recording duration for the last cue.
  Keep the optional class film separate from the selected mission. The menu
  opens reel 9 with no seen bit or match worker. Return to the same selection
  after skip or completion. `training.js` owns the two spoken timelines, cuts,
  key prompts and effects. `training-cast.js` stages five class demonstrations
  in the daylight town. Keep the two shots per class aligned with the actual
  equipment and use the configured interact key for the scout.
  `film-sound.js` clocks the 20.35-second briefings and 38.85-second class film. Mix speech, orchestra
  and staged effects through one mono optical track with gentle speed drift.
  Keep the clearly audible projector loop separate. Release every source on skip or exit.
  `command-map.js` draws
  the shared mission preview, command map and minimap. `compass.js` rotates
  the round map to face forward. Both maps show allies and the last position
  of opponents seen by a teammate within 30 seconds. Keep each report fixed
  until another visual observation. Expire it on respawn or leg change.
  From confirmation to last impact, pulse a red circle on the compass at
  each friendly airstrike mark. Share its 25 m radius with bot evacuation.
  Use the followed actor's team, hide warnings in neutral flight and keep
  rings steady with reduced motion. Show no predicted individual drops.
  Only neutral free flight and the paused observer overview show both sides.
  `personnel.js` assigns a name and appearance per site, team and squad slot.
  Keep the Italian-led Libyan detachment on the three North African sites and
  the individual reservist in the second Axis squad at Gießerei 7. These
  fictional assignments never change abilities or AI. Preserve the same face
  in the briefing, field and voxel HUD through class changes and uniform theft.
  `instruments.js` defaults to the team head from the soldier kit via
  `field-portrait.js`. Keep the HD `portraits.webp` option, four wound states,
  helmet loss, blinks and flinches. Reduced motion keeps the still poses.
  `signals.js` formats the stage rate, estimated time, vehicle and flag status,
  first-aid and charge hints. Share charge placement checks with the worker.
  Mark damaged wagons, tanks and visible nearby emplacements with a wrench.
  Show repair progress at the object and remove it when service completes.
  Limit bearing, hit confirmation and the deployment cue to the local player.
  Share the confirmed contact in `signals.js` between HUD and shooter audio.
  Distinguish body, head and friendly fire. Ignore previously downed targets,
  observers, misses and blocked damage. Reduced motion keeps the marker still.
  Rasterize the damage arc with its shadow at HUD construction. Only rotate
  and fade the sprite during combat.
  Keep toggle crouch (C), held crouch (Ctrl) and prone (physical Z) separately
  rebindable. Label physical keys with the keyboard layout where available.
  Shove defaults to T. Consume each key press once with a 1.25 s cooldown
  and share the action time between the first-person and soldier rigs.
  Number only available radio commands in display order. While radio is open,
  top-row and keypad digits activate the corresponding button once per press.
  Keep simulation, frame acknowledgements, HUD, audio and movement live.
  Release fire, zoom, use and pointer capture, then reacquire the pointer
  on return. Keep other pause screens and focus loss independent.
  Styles live in
  `ui/css/desktop-app-voxel-territory.css`. `store.js` owns the local profile.
  `equipment.js` renders held tools, racks and drops from the same supply layouts.
  `collapse-sound.js` maps strain, timber, collapse and landing phases to separate
  recordings. Preload the five collapse takes and shuffle once per cycle
  without adjacent repeats. Play the landing accent on actual contact.
  Reserve playback for structural breaks and landings separately
  from blasts and small spalls. `ambience.js` positions fire, aircraft and motor beds, and fades in
  underground sound. Mix one crackle loop for the strongest facade or debris
  fire, including replicated fires. Boost the first 8 m and fade out by 18 m.
  `horizon.js` plays six independent distant cues from the
  match clock. Alternate two takes per family, rotate families without adjacent
  repeats, pan in world space and fade indoors. Never queue past a map change.
  `receiver.js` groups each radio voice with its static and switch clicks.
  Let tactical calls take priority over chatter and HQ over queued reports.
  Duck active transmissions to 28% under newer calls and restore them after
  the last covering carrier ends. Keep their captions and hold down world
  effects through overlapping speech. Drop superseded queued acknowledgements.
  Clear all lines on mute, team or scene changes.
  Use five takes per language for the 30-second warning, victory and defeat,
  three for airstrikes and four for other tactical messages. Preload only the
  next take for airstrikes and each closing call. Exhaust each shuffle before repeating. Preserve
  rotation across maps, including result calls. Time queued calls and captions
  with the chosen clip duration plus the carrier lead and tail. The static
  should be clearest at both ends and quieter under the words.
  `radio-chatter.js` rotates twenty-five incidental calls per side without replacement.
  Start after 55–95 s, then wait 85–145 s or longer. Use living bots, keep
  tactical calls and captions first and avoid speech across team switches.
  On a quiet channel, a nearby bot can ask a living specialist for supplies
  or, at 50% HP or less, for medical help. Retire that request on recovery.
  Preserve downed calls and manual orders. Space requests by 22–32 seconds,
  wait 65 seconds per caller and preserve human orders and simulation RNG.
  `tunnel-voices.js` plays nearby world speech around the midpoint once per
  crossing, five shared lines plus one for the crypt or maze per language.
  A local fight replaces those asides with alternating, unfiltered German
  and English taunts from living participants, six per side. Gate new lines
  on distance, combat and radio priority. Let live speech and its caption run
  to Web Audio completion through brief contact loss or a tunnel exit. Duck for
  radio, fade with distance, stop on death or session change. Never acquire a target from a voice.
  Keep both on the presentation clock, independent of simulation randomness.
  Play `rocket-launch` at its original pitch for Panzerfaust launches only,
  without a second room echo. Preload `mortar-launch` and play the complete
  recording once on mortar load. Commit ammunition and aim then. Start flight,
  flash and recoil on ignition 220 ms later, without a second latch or report.
  Keep the CC0 tank launch. Use the firing event's
  mount, slot and team with the shooter's primary profile. Both MGs use MG 42,
  sidearms use Luger, the carbine and scoped rifle use K43, and compact weapons
  use Thompson for Allies and MP 40 for Axis. Preload all five reports from
  `audio-takes.js`. Fall back to the CC0 shots on load failure and retry.
  Preserve per-actor pitch, calibrated gain and the 92 ms room return.
  Reserve separate voices for nearby and distant reports. Fade remote
  shots and launches from 60 to 90 m and preserve tunnel attenuation.
  Select the brief metal cue from the pre-damage
  helmet state. Preload the three short, centred confirmation cues on the
  dedicated feedback channel and keep the physical impact brief during bursts.
  Preload all four hand grenade reports. Play one immediately at normal speed
  per audible ground or air burst. Scale grenade report and pressure gain by 0.8.
  Use `audio-takes.js` for independent shuffled
  cycles for grenades, mortar impacts, rocket impacts and each radio call,
  without repeats across cycle boundaries. Preload all five impacts per weapon,
  playing one at normal speed per audible blast. Reserve the short CC0 blast for mines. A live mine latches one enemy life and
  emits `mine-pressure` once. Allow braking, hold indefinitely at rest and
  explode only on release. Keep disarming and spotting rules independent.
  On the first downward hand grenade contact
  play `grenade-soft` on loose terrain and the supplied rattle on hard surfaces.
  Keep the rattle for smoke grenade landings. Play landing sounds at normal
  speed. Never cue them on previews or air bursts. Track the gas hiss once per smoke cloud in
  `ambience.js`, seeking by cloud age for late listeners. Keep the existing
  vent for MG overheating. Filter distant or obstructed blasts without a second onset,
  metallic overlays or the 92 ms room return.
  `airstrike-audio.js` reserves a map-wide report under the same master
  volume and limiter. Within 45 m in 3D, refresh one ten-second hearing
  envelope per outdoor listener. Clear it on entering either underground route
  or any Frostpass passage. Keep the report audible without starting a new
  tone inside. Keep this independent of the 50 m pressure test.
  Clear the tone and filters on mute, listener change and scene reset.
  `post-radio.js` plays the 10-second receiver loop at neutral and owned
  command posts within 4 m of the listening camera. Preload it at round start
  and keep it audible above the outdoor bed near the set. Cancel pending playback
  on exit and mute. Rotate the five bulb pops without immediate repeats.
  Domestic valve radios share one regional music loop per site. Use the
  nearest intact set within 3 m in three dimensions. Follow match time and
  cancel pending playback on exit, destruction, mute or mission end.
  Register the case, grille, knobs, lit dial and supporting board together
  in `excavation.js`. `lamp-damage.js` removes only the set on impact
  or loss of support. Replay outages on quality changes and reset each leg.
  `audio.js` owns gesture-gated playback, mixing and cleanup. `footsteps.js`
  aligns recorded boot contacts, matches their energy and varies the sound
  independently of left and right. Mix wet mud only on exposed soft ground in rain.
  Keep the original buffers for other effects.
  `action-audio.js` mixes contacts, movement, kit, work and objective sounds
  separately from gunfire. Measure bullet impacts from the contact, including
  water. Use six shuffled takes each for wood, metal and stone at full gain
  through 2.5 m and five takes per other bank. Fade material contacts and
  tank ricochets to silence by 10 m. Accent a crack with a short glass chip
  and a shattered pane with the longer glass falloff out to 20 m.
  Advance an independent shuffle only after range and burst gating. Use the
  actual hit part for wood and the local ground and shelter for soil or snow.
  Use actual hit and landing positions, one shower
  per affected blast and one flyby per passing rocket. Never advertise a
  hidden mine. Gate track and wagon loops by motion. Drop stale cues on a
  camera switch, pause, leg reset or closure.
  `mechanical.js` follows armed and reload clocks in snapshots. Alternate
  five quiet armour ricochets at bullet contact points on convoy and
  scenery tanks. Mix short sections of the existing helmet and deflect
  recordings on demand and advance the shuffle only on audible hits. Alternate
  local ticks below 5.5 m. Preload one reload per primary profile and one for
  the pistol. Use the reload's actual sidearm flag and duration for all three
  phases, including veteran timing. Discard pending phases on interruption. Preload and mix
  ratchet, saw and hammer in sync only during active engineering repairs.
  Prioritize the listener's own repair, otherwise the most audible worker within
  13 m. Cancel late decodes and fade on interruption.
  `wounded-voices.js` consumes each `painAt` cue at most once and plays a
  single positional voice from twenty preloaded, locally shuffled takes per side.
  Share 1–16 and select 17–20 by the casualty’s team. Subtitle the two
  spoken pleas and leave gasps unfiltered. Gate subtitles by audible gain,
  same floor and listener distance (8 m in, 9 m out), including changes of
  spectator camera. Clear captions on cancellation.
  `field-voices.js` owns the three fall cries, ten quiet recovery efforts
  and ten reassuring lines per team. Use the same 3 m projected drop for
  free falls and ragdolls, including shoved bots and airborne revivable
  casualties. Play one cry within 26 m until landing. Keep dead bodies,
  low knockdowns and ladder travel silent. Exercise real snapshots in the
  presentation suite. Roll once per treatment at 30%, with
  a 2.85 m range. Use 1.32 gain before distance falloff for treatment only and
  taper it smoothly beyond 1.6 m. Fade on interruption, mute, landing or leaving earshot.
  Play eight shuffled hit reflexes from
  the struck actor for confirmed shots on active soldiers. Center the player
  or followed bot, cut off at two metres, and space bursts per actor by 360 ms.
  Keep these separate from knife, recovery and downed voices.
  For wounded voices, commit a cue and its take only on playback. Retry failed decodes and give
  a nearby casualty priority over a distant one within 23 m. Only play recent
  cues from settled, revivable actors. Recheck eligibility after decoding,
  soften the first three metres, attenuate across floors, duck under radio
  and fade on revival or death.
  On a damaging knife hit, play one of four short excerpts of the pain
  recordings at the victim. Shuffle separately from the wounded voice and
  finish before the next swing. Misses and protected teammates get no cry.
  Shuffle all five cloth impacts on direct bullet hits without adjacent
  repeats. Each includes its own short air lead. Keep helmet
  hits distinct. Test a passing ray against the local stance before the
  first obstruction. Only the live human hears a miss closer than 0.5 m.
  Give the five directional head passes priority over the body pass. Use the
  head centre from `rules.js` for the current pose and test against the final
  ray length. Never double a direct hit or play the private cue in free flight.
  Play a pressure thump only for a recorded strike on the current listener.
  Separate the two pack throws from pickup and the trunk fracture from landing.
  `concussion.js` drives short first-person offsets without modifying aim.
  Mortar and airstrike impacts shake laterally for up to 380 ms. Keep the
  centre clear on damage and fade the red edges to zero over 300 ms.
  Follow the current first-person subject for edge colour and bullet
  reaction. Ignore earlier hits on a switch and keep free flight clear.
  Drive subtle head roll and lateral motion from foot contact, suppress
  during aiming and respect reduced motion. Never change worker aim.
  Emit plaster only under surviving room slabs after cuts have been applied.
  Disable both effects for reduced motion.
  Crossfade street and tunnel ambience for the current listener. Keep
  radio calls clear across floors and stop both loops on a map change.

## Local Contracts

- Keep rules independent of the renderer, clock and DOM. Use metres, Y up, X/Z map
  coordinates, a seeded random stream and 120 Hz steps. Support 8 or 16 per team
  in every offline format with one human, or all bots in self-play and Spectate.
  With `world.serverTick`, prepare fracture grids and falling paths between damage
  passes. Reject stale supports before committing a fracture. Finish trajectories
  against release-time geometry before contact damage can start. Keep offline
  damage independent of the server scheduler.
  Online, route controls by slot, generation and life. Only the server assigns seats,
  runs bots, resolves damage and awards XP. Never restore local progress to an online
  slot. Predict only unacknowledged movement for up to 500 ms. Reconcile visual
  motion without delaying aim, moving through cover or masking a life change.
  Keep all 16 disconnect messages aligned with the server (ten consecutive samples above 175 ms).
  Only pure spectators are exempt from the server's sustained latency limits.
  Never auto-reconnect after a deliberate high-ping disconnect.
  Spectator controls must respect the server's view and round restrictions. Keep
  contiguous team slots and the 5 Hz decision cycle for every bot. Remember
  team size separately in options and checkpoints. New games default to 16 per
  team unless a valid preference exists. Checkpoints missing a team size retain
  8. Preserve roster size and each slot's XP before spawning the return leg.
  Require physical access to escort or contest a wagon. Match flag capture,
  HUD and banner height to the surviving walkway or ground within one metre.
  Use `missionMinutes` for the briefing and the first mission clock.
  Frostpass allows 15 minutes with either team size for the valley crossing,
  field repairs and depot attack. Keep arena and stopwatch overrides separate.
  Letzte Bergfahrt allows 22:00 for 8 × 8 and 23:00 for 16 × 16.
  Publish snapshots and drain events once per message. Rebuild routes on gate changes and breaches.
- Check bot sight on acquisition, tracking, scout marking and equipment use.
  Require a personal view inside the cone and within 150 m in light or 75 m
  in the dark (night, ember and underground). Reject hidden contacts even
  at close range, after a hit or when marked. Keep only the last visible location.
  Smoke lasts ten seconds from impact. Use the same non-shrinking radius and
  declining density in both renderers. Over the final 4.5 seconds, accumulate
  the remaining haze along each sight line across clouds on both teams.
  Preserve solid contact checks for pickups, radio work and devices inside smoke.
  Eligible users on opposite teams contest a command post even when one
  side owns it. Defenders alone never dismantle their own post.
- Derive footstep contacts from ground travel in the simulation. Only bots
  without a living teammate within 20 m react to enemy steps closer than 6 m.
  Hear scouts at crouch speed or slower only within 2 m. Preserve visibility,
  wall damping, tunnel separation and cooldown. Remember a brief bearing,
  never an identity. Lead the shoulder turn with the head on the pose clock.
- `marksmanship.js` shares scope sway between view and shot direction and
  widens the cone only for rapid MG fire. Apply a repeatable stance-dependent
  kick to handheld player aim at the fixed simulation step. Preserve mouse
  corrections through recovery. Keep the engineer's carbine rise visible in
  zoom, increasing with quick follow-up shots. The scoped scout rifle peaks
  near 3° standing, 2.3° crouched and 1.65° prone. Apply the extra rise
  vertically after tracing the shot, without increasing horizontal drift.
  `squad.js` chooses short bursts
  for visible groups and rechecks the target with each shot. Follow the
  medic's bent posture in `rules.js` and `world.js` during treatment.
- Give a human target a small advantage on Easy and Normal. Add 80/50 ms
  respectively to the bot's reaction on acquiring a new target and widen
  its firearm spread by 6/3%. Online only, multiply all bots' firearm spread
  by 1.05, including mounted guns. Keep offline bot duels, offline Hard,
  player accuracy, hit volumes and damage unchanged.
- Schedule wounded voices in match time on a separate random stream. Muting,
  decoding, radio priority and observer position cannot affect bot decisions.
  An available enemy bot within 5 m may turn to the cue. Require personal
  sight and a close approach before using the chosen class slot (1 or 2).
  Cancel on lost sight, revival, movement of the casualty or urgent duties.
  Preserve the original score and death count when the revive window ends.
- Check for collapsing structures at each movement update, even in a group.
  Use the strain warning before release and the swept blocks after release.
  Check clear runs on the bot's floor and wait outside the footprint until safe.
- On the street, favour protected positions and alternate movement with a nearby
  partner. Recruit a third available bot under pressure, near a contested
  objective or a casualty. Share only a brief last sighting. Require personal
  sight to engage. Reassign the movement turn on arrival or loss of readiness,
  keep valid pairs together after a departure and release stale groups.
  Bias equally short paths away from crowding and recent casualties. Keep
  group links and the current leader visible only to spectators.
  Use the current navigation links and solid geometry for cover and recheck it
  after damage. Hold the selected crate briefly across lost contact, give
  crouching and standing separate exit margins and pause before peeking again.
  Keep orders, rescues, crossings and hazard avoidance responsive.
  Allow one stationary prone bot per side when a protected post offers low
  sight lines and enough floor space. Release it when the task or view changes.
- Keep one active diversion per team. Prefer a healthy partner already off to
  the side and free of recent contact. Use a fixed observed location and actual
  walk links for the side route. Require a useful exit and a reachable approach
  for a tunnel diversion. Hand off observation on a fresh sighting. Release
  obsolete assignments without reversing an active climb underground.
- Blend braking with separation, retain the chosen side of a detour and
  derive idle turns from sustained actual movement. Finish a bot's ladder
  traversal on its chosen floor before replanning or changing direction.
  Start the walking progress timer at dismount, including after a queue.
- Keep the stylized voxel figures. Use natural weight transfer, asymmetric
  foot contacts, gaze leading turns and momentum on landing. Animation must
  not move collision shapes or delay camera aim. Reset on a new life or a
  discontinuity. Ease bot stance on the pose clock and limit slopes at
  turns and stops. A held pose cannot advance a step or replay its sound.
  Deliver alternating foot cues from the rendered gait to the mixer once
  per frame. Keep gait sampling independent of the worker's fixed step.
  Reduced motion suppresses idle drift, hand sway and camera bob. Keep
  `stepView` tied to foot contacts, below a quarter degree of sprint roll
  and absent during zoom, climbing and mounted fire.
- Keep the mill's rotating envelope in `world.js` aligned with `machinery`.
  Block movement, routes and rays until the landmark falls. `spacing.js`
  projects strides against occupied bodies and queues climbers. Respect
  floor height and stationary guards. Hide a model enclosing the camera.
- Every map has three ordered tasks, a secondary flag and two raised walkways.
  Keep two open houses with three upper floors each, two towers and three walkable hills
  on every map. Preserve ladder access and window openings in collision and rendering.
  Only well ladders accept access below street level.
  Start automatic climbs by projecting forward travel onto the visible
  rungs, even close to the rails or approaching diagonally in a sprint.
  Intact rungs block walking through from either side. Passing behind a
  ladder, strafing or backing across a landing must leave the player in control.
  On forward well entry, turn toward the rungs over the rim and back toward
  the passage at the bottom. Preserve mouse input throughout and retrace
  the turn on reversal. Keep free aim on all ladders. Bound horizontal travel
  onto rungs and landings to walking speed. Use the same height-driven rung pitch
  for figures and first-person hands. Stop on release and dismount on solid floor.
  Track the apex through a drop and reset it on the ladder or at contact.
  In `squad.js`, check bot support before stationary actions and route waits.
  Step back onto a reachable rim or fall with normal landing damage after
  a floor or tower gives way. Preserve attached climbers on intact ladders.
  Use the horizontal body radius for landing on parapets and sills, including
  surviving sections after a cut. Allow a short crouch under a window lintel
  only once the player clears the sill. Keep the standing clearance check.
  Keep transport clearances, flag and objective positions consistent across the simulation,
  tactical map and world. Use `spawns()` for both deployment and map markers.
  Preserve both sides, five classes, campaign and single-map objectives, two-leg
  stopwatch and single-life rounds. Keep the two shared XP tracks after the five
  class tracks. Older checkpoints start the shared tracks at zero.
- Each newly earned human skill star advances the sum of all seven tracks.
  `promotions.js` maps grades 0–28 to faction titles and insignia. Show the
  current grade on Tab and a 3.2-second HUD citation on award. Keep words
  whole and the notice layout independent of the victory card. Play one
  promotion cue per snapshot, never for a loaded checkpoint or a bot.
  A confirmed rank reset clears the saved XP and paused player's stars and
  bonuses. Preserve the campaign map, settings, statistics and current stock
  within the new limits. Spectators cannot reset a bot.
- On an empty pistol or primary with no reserve, click once per trigger
  press for the local player. Keep automatic reload and item warnings distinct.
- `panzerfaust` uses five-minute rounds on any site. Compare team kills at
  timeout and preserve ties. Keep objectives, class changes, XP and ammunition
  pickups out of this mode. Give every actor only slot 5 with unlimited
  ammunition on every spawn. Enforce the same cooldown in simulation and HUD.
  Held fire repeats. Start the selected respawn countdown immediately on elimination.
- The adapter only imports the built runtime on open. The game loads its own module
  worker. Suspend on loss of focus. Abort, release pointer capture, terminate the worker,
  close audio and storage and release GPU resources when the window closes.
- Store settings, aggregate stats and the campaign mission checkpoint locally in
  IndexedDB `aurago.voxel-territory`. Storage denial leaves the session playable.
  Close late opens on cancelled or failed loads, even after a blocked request.
  Translate every key in the sixteen desktop dictionaries, including captions.
- Keep quality IDs 0–2 for manual choices, 3 for classic Ultra and 4 for
  Automatic (new profile default). Migrate legacy 5 to Ultra with the previous
  ray state. Retain 5 only as an active RT4 diagnostic. Persist the classic
  choice even while RT4 overrides it. Sample active gameplay at the real
  frame cadence. Ignore pauses, menus and the worst frame of each sample.
  Allow three slow samples before downgrading, two for severe sustained
  pressure on hardware and one for severe pressure on software on the classic path.
  Wait for sustained recovery before raising automatic quality.
  Keep HUD text at display resolution and gameplay independent of rendering.
  Persist `showFps` as an opt-in boolean. In play and Spectate, show the measured
  frame rate under the clock on every quality setting. Reuse the controller's
  active-play samples and update the text only when the rounded value changes.
  Start Automatic on Ultra when supported. Limit Automatic to about 3.32 million
  internal pixels and reuse existing town geometry across adaptive quality changes.
  Manual settings retain up to 160% scale on high-DPI screens.
  Prefer WebGPU. On missing capability, initialization failure or device loss,
  use WebGL 2 without restarting the match or replacing the input canvas. Failures
  of the ray-traced level (shader or frame errors) keep WebGPU and use the classic path.
  Show the active API in graphics settings. Bound WebGPU submissions to two
  outstanding frames. Use completion times to avoid downgrading on a slow
  display when rendering fits the 20 ms budget. Report actual frame cadence.
  Start software rendering at 50% scale and keep the adaptive recovery path.
  Fall back to High when Ultra is unavailable. Release render targets, the
  ray-traced targets and both light volumes on shutdown or downgrade. Keep movable
  and breakable props out of the bake.

## Ray tracing

Only the saved `raytracing` checkbox can request RT4. It defaults off.
When checked and available, show locked Ultra and use full RT4 at every
frame rate. Clearing it restores the saved classic preset. Automatic adjusts
classic quality and resolution only, even after RT4 has warmed the device.
When unavailable keep the classic preset active. Allow an existing check
to be cleared, disable re-enabling it and show the localized fallback hint.

`gpu-ultra.js` owns pipelines, per-window targets, bind groups and the frame graph.
RT4 enables direct shadows, reflections, dense indirect light and light shafts.
`ray-quality.js` tracks camera profiles and history resets. The last vec4 in
`Frame` holds the indirect, mirror and fog weights and the restart mask.
Inspect `graphics.rtTier`, `rayProfile`, `rayWeights` and `bounce`.

- `ray-shapes.js` turns the outer faces of a voxel model into a few axis-aligned
  boxes with the same volume. It also builds the threaded box trees.
- `ray-scene.js` reads the boxes of the Three scene on the CPU. It keeps a
  half-metre grid of 256 x 72 x 172 cells from `layout.origin`, a far tree for
  boxes outside that grid, up to 4096 moving parts, of which the last 256 are kept
  for what the player holds.
- `ray-lamps.js` gathers up to 128 lamps for `ray-scene.js` and uploads them with
  the light tiles, which say which lamps reach a place. Include all authored fixtures as
  candidates independently of the eye. Reserve the reach fade for fittings.
- `gpu-trace.js` owns the layout constants, the WGSL traversal (`nearest`,
  `blocked`, `blockedAll`, `nearestHand`), lamp sampling (`sampleLamp`,
  `rayLampMask`), the radiance cache and the blue-noise texture.
- `gpu-raylight.js` owns the direct pass (sun and lamp visibility), the diffuse pass
  (cosine rays and underwater rays), the specular pass (mirror rays only for
  surfaces smoother than roughness 0.6), resolve and the composition.
- `gpu-denoise.js` owns the motion pass and the temporal and a-trous filters.
- `gpu-surfaces.js` holds the G-buffer entry, the glass entries (`paneEntry`,
  `lensEntry`) and the wave slopes. The classic entries stay above them.
- `gpu-sky.js` paints the sky map and the functions for clouds, stars, moon and sun disc.
- `gpu-fog.js` runs froxel fog and light shafts from 0.3 m to 90 m.
- `gpu-smoke.js` lights and integrates smoke, fire and dust volumes, up to 48 per frame.
- `gpu-post.js` runs TAA, bloom, automatic and local exposure, white balance and
  the tone curve.
- `gpu-leaded.js` finds the coloured light of the leaded windows for group 3.

Pass order in `gpu-ultra.js` `render()`:

1. `sky.encode` repaints the sky map.
2. `prepass` draws the occluders into the visibility target with the classic `front` pipeline.
3. `gbuffer` writes albedo, normal, params and emission for solid items and the
   hands. The emission alpha carries the motion slot.
4. `motion` writes the motion vectors and the history masks.
5. `direct` finds sun and lamp visibility. Group 3 carries the windows.
6. `diffuse` traces alternating surface pixels. On maps with water, a separate
   `submerged` pass fills water pixels in the same target at full resolution
   before denoising. Keep the two ray paths separate for driver compile time.
7. With reflections, `specular` traces mirror rays for smooth surfaces.
8. `denoise direct`: temporal, then a-trous steps 1 and 2.
9. With indirect light, `denoise diffuse` runs temporal and a-trous steps 1, 2,
   4 and 8, writing history first and finishing in `bounce[0]`.
10. With reflections, `denoise specular` runs temporal then spatial filtering.
11. `resolve` combines materials with filtered light or classic sky visibility.
    Rebind the map's probe volume even if the screen size has not changed.
12. `glass` draws panes (painted water is skipped), hand lenses and sparks.
13. `smoke.encode` lights smoke and fire into their own full-resolution target.
14. With shafts, `fog.encode` writes the froxels and light shafts. Group 3 carries the windows.
15. `compose` adds sky, lit surfaces, fog and smoke into the HDR target.
16. `post.encode` runs TAA, bloom, exposure and tone mapping into the output.
17. `flash` draws the muzzle flash over the hands with `classic.flash`.

Contracts:

- Depths above 0.5 belong to what the player holds. `heldAt()` maps them with the
  hand projection and `positionAt()` places them in the world (`gpu-raylight.js`).
  Held depth is `0.5 + 0.5 * depth`. World depth is clamped to at most
  0.4999 (`gpu-surfaces.js`). The flash pass uses the depth range 0.5 to 1
  (`gpu-ultra.js`).
- Lamp light in the rays and in the radiance cache is irradiance divided by pi
  (`gpu-trace.js`). The sun is a visibility bit. It multiplies the sun
  radiance in `f.glow` at shading.
- The motion matrix slot travels as half-float bits in the alpha of the emission
  target. The G-buffer writes `u32(emission.w) + 1024` (`gpu-surfaces.js`).
  `motion` reads the bits, subtracts 1024 and treats 0 as no slot (`gpu-denoise.js`).
- Keep the diffuse pipeline's `STRIDE` (2 or 4) and dispatch width in sync.
  Stagger rows by half a period so waiting pixels (alpha -2) have an axial
  neighbour for the temporal filter. Water (alpha -1) traces every pixel every
  frame. Keep direct light and specular resolution independent of this choice.
- Fog injection assigns four workgroups to each 32-column block. Each group
  shares one light phase. Use the remapped cell for noise, history and writes.
- The water surface is not in the ray scene. Transparent meshes are skipped, and
  so are meshes that are neither boxes nor casters (`ray-scene.js`).
  The water plane in `scene.js` casts no shadow. Water is shaded in the
  G-buffer as class 1 and refracts its diffuse rays in `underwater()`.
- A source with a radius between 0.11 and 0.8 m has a housing that the rays can
  hit. The mirror draws the other sources as spheres (`gpu-raylight.js`,
  `ray-scene.js`).
- Group 3 of the direct, diffuse and specular passes and of the fog pass carries
  the leaded windows (`gpu-ultra.js`, `gpu-fog.js`). Group 3 of the glass pass
  holds the last frame instead (`gpu-ultra.js`).
- `userData.torches` burn as volumes only on the ray path (`gpu-batches.js`).
- The painted halos around lamps (points without vertex colours) stay out of the
  ray path. Bloom and the lit air draw that glow from the real light.
- Only the default WebGPU limits are requested (`webgpu.js`).
- Reduced motion passes time 0 (`scene.js`). Clouds, caustics, water, smoke
  and fog drift read the time, so they stop. Sampling runs on the frame index in
  `f.ray.x`, so it continues (`webgpu.js`).
- WGSL reads `a<b,c>d` as a template list. Put comparisons that are arguments of
  `select()` in parentheses.
- Write new shader code and data here. Do not add third-party shader code or assets.

To add a glowing object:

- Use `MeshBasicMaterial`. The G-buffer treats it as unlit and emissive, and the
  ray scene reads its colour as light (`gpu-batches.js`, `ray-scene.js`).
  Keep it opaque.
- A small solid glowing box lights the room by itself near the eye. Its faces must
  total at least 0.15 m², its sides must be 0.05 to 1.3 m, and its brightness must
  be enough (`ray-lamps.js`). Only fittings within 40 m of the eye become
  lights (`FITTING_REACH`).
- For a light of its own, add a visible `PointLight`. Its radius is 0.3 m, or 0.05 m
  when its reach is under 4 m. `userData.blast` gives 0.9 m (`ray-lamps.js`).
  A 0.3 m source needs a real housing box, because the mirror shows that
  box instead of a sphere.

To add a moving object:

- A box mesh enters the ray scene when it is visible and opaque. It is either a
  `BoxGeometry` or a batch with `userData.boxes`, indexed, with 24 vertices per box.
  It must have no `uniformPart` and no `map`. A box that is turned or moves becomes
  a moving box (`ray-scene.js`).
- Any other mesh enters when it casts shadows. Its voxel boxes are used when there
  are at most 2048. Otherwise its bounding box is used, and only when it is at most
  8 m across. A casting instanced mesh enters as instances (`ray-scene.js`).
- Hidden branches stay out unless a node has `userData.traced === true`
  (`ray-scene.js`). Set `userData.viewer` on the player's own body so that
  hand rays pass it (`ray-scene.js`).
- Moving parts keep no radiance cache. When there are more than 3840 of them, the
  nearest are kept (`ray-scene.js`).

To add a material:

- Choose its G-buffer kind in `gpu-batches.js`. `userData.windowGlass` gives 4
  (translucent glass). A `map` gives 2. A `MeshPhongMaterial` gives 3 (water). The
  masonry material or one with `uniforms.bulbs` gives 1 (wet, scorched and downward
  faces). Anything else gives 0.
- `userData.liquid` and `userData.foam` set params.z to -1 and -2. The glass pass
  reads them (`gpu-batches.js`, `gpu-surfaces.js`).
- Finish and grain come from the `vtSurface` attribute (`surface-materials.js`).
- Transparent materials never enter the ray scene. Unless they are alpha-tested
  cutouts, they go to the glass pass.
- Add ray-traced shading next to `gbufferEntry` or `paneEntry`. Leave the classic
  `surfaces` code unchanged.

What falls back, and when:

- Load classic WebGPU alongside the game resources. Only explicit Ray tracing
  waits for the optional kit before the menu opens or
  settings close. Bound each compile to ten seconds. On failure or timeout keep
  the classic renderer for that window. Ignore late results. Abort releases
  the device and profile. Keep the saved classic preset on fallback.
- An exception in a ray frame makes that frame draw again on the classic path. A
  validation or out-of-memory error from the frame's error scopes arrives later.
  Either one calls `fail()`, which sets `broken` for this renderer. Frames after
  that use the classic path (`webgpu.js`).
- Device loss or an uncaptured error: `draw()` throws and `scene.js` moves
  the view to WebGL 2. This does not reach the classic WebGPU Ultra
  (`webgpu.js`).
- Map or quality change, resize, or an eye move of more than 2.5 m: the histories
  reset (`webgpu.js`). A cut keeps the histories and only lets
  the radiance cache adapt faster (`webgpu.js`, `gpu-trace.js`).
- Classic frames release the ray-traced targets (`webgpu.js`).

Test: `scripts/test-voxel-territory-rays.mjs`, called from
`scripts/test-voxel-territory.mjs`. It needs no GPU. It compares the box grid, the
far tree, the light tiles, the shape boxes and the traversal with a brute-force
search, before and after cuts.

## Work Guidance

- Use local assets with provenance in `assets/voxel-territory`. Preserve the source
  and payload split. There is no app-specific size cap. Check packaging with assetpack
  after adding media. Keep pack integrity and recovery checks intact.
- Follow the multiplayer handbook for team interactions. Use cumulative damage
  and first-hit helmet protection. In class modes allow 30 seconds for a revival.
  Outside single-life rounds, death or giving up with the jump key starts a personal
  respawn timer. Offer 10 seconds (default) or 3 seconds in the lobby and
  remember the choice locally. Apply it to both teams, including bots and both
  stopwatch legs. Use the match snapshot for the give-up hint and keep the
  option hidden in single-life rounds. Cycle living teammates with left and right clicks.
  Protect each player and bot for five seconds on spawn, including online seat
  handoffs. Medic revivals retain two seconds. An attack ends either protection.
  Keep the bots' opening pause for special equipment at two seconds at most.
  Keep the local identity, input and simulation clock independent of the camera.
  Spectate is local and read-only. Keep camera controls out of the worker and
  reject commands in bot-only matches. Never update campaign progress or player
  stats when observing. Allow cycling living bots on either team. Interact
  recalls the parked camera. Space detaches at the rendered eyes and direction
  of the watched bot. Require a fresh press for ascent and respect custom bindings.
  On the paused observer map, preview active groups and select a living
  member locally. Keep the watched name first and mark the moving turn separately.
- Pack effects and credit require a valid pickup. Keep charge, inventory, range
  and obstruction checks in the simulation for both teams. Bots use the same
  actions and consumables as players. Preview trajectories with the simulation's
  collision routine without applying effects or advancing the random stream.
  `grenade.js` shares hand grenade bounces and surface checks with the bot
  preview. Run at 30 Hz relative to release. Detonate after three seconds
  of match time, even in flight. Impacts never reset or shorten the fuse.
- Issue two hand grenades per actor and mission, none in launcher-only mode.
  Check stock or class charge before selecting grenades, smoke, timed or
  remote charges. Keep the current slot and reload, play one private blip
  and show the localized reason. Scroll past unavailable items. An existing
  remote stays usable regardless of charge.
  Preserve the count through resupply, revival, respawn, class changes and
  stopwatch halves. Bots confirm contact and a worthwhile target before
  spending one. `evacuation.js` treats landed grenades as local threats
  until detonation. Respect cover, friendly fire and the safety of the route.
  Relay a warning once per endangered side and grenade with a 2.5 s team
  cooldown. Shuffle four urgent, unfiltered male shouts per side independently.
  Keep the full clip and its local subtitle clear of the next shout for at least
  1.15 s. Preserve the simulation's hearing checks regardless of listener settings.
- Warn both teams once at 30 seconds remaining on the match clock, including
  fractional stopwatch limits. Early victories go straight to the result.
  `missionRadio` also emits paired orders by attacking side on tank or
  wagon disablement and successful arming of a depot charge. Prioritize
  the order over queued traffic. Ordinary charges remain off this channel.
  Keep four urgent male ElevenLabs readings for each order in German and English.
  The escorted tank travels at 0.63 m/s while operational and accompanied.
- In class modes keep the knife on 1 and the soldier mortar on 6. Share swing
  timing across first-person and world rigs. Use one fixed-step arc for the marker
  and live projectile. Preserve inventory and charge on a rejected action.
- Hold a revive for 3.5 seconds, arming and charge defusal for seven seconds
  and mine defusal for 2.5 seconds. Only engineers repair and defuse. Keep
  six seconds of work per wagon and eight per tank, independent of boosts.
  Preserve partial vehicle repair work. Start a 12-second fuse after arming.
  `placement.js` owns fixed guns on Hafenfeuer, Salzpfanne, Regental and Frostpass.
  The Use binding toggles a single gunner. Keep the pedestal solid, limit
  traverse and preserve personal stores. Launcher-only mode removes the gun.
  Bots walk around the stand to the grips. Limit traverse speed and acceleration
  on both axes, including scans. Require reaction and steady aim before firing
  on a new contact. Preserve the player's direct mouse input.
  The Frostpass gunner, including the final two metres to the grips, must
  wait for infantry to clear either portal by four metres before tracking
  or reporting them. Keep human gunners
  and the ridge independent of this limit. Use the same rule on reacquisition.
  Five seconds of sustained fire locks the weapon for five seconds across
  gunner changes. Signal heat and venting in the HUD and positional mix.
  `muzzle.js` vents short wisps from the current muzzle in world space
  during cooling, including after dismount. Suppress them in reduced effects.
  Only exposed launcher, mortar and airstrike hits disable a gun. Require
  twelve uninterrupted seconds of engineer work. `heavy-mg-view.js` keeps
  the sights, hot barrel and muzzle aligned with the simulated pivot.
- Only field support can mark a visible open-air surface through binoculars.
  Share two calls across both teams per round. Use simulation time for the
  ten-second approach and four to six drops in a 30 m diameter. Each impact
  checks current cover, cuts paving, bursts remaining glass within 100 m and
  applies up to 10 m of travel with quadratic falloff over 50 m. In `collapse.js`,
  measure the 30 m structural wave to prior masonry cuts in three dimensions.
  Ignore glass-only hits and intact walls. Delay release by travel time and
  share the existing facade fall, full-frame cancellation, debris and replay.
  Preserve the lining above tunnels and keep depressions on the surface navigation layer.
- A scout can take one uniform per fallen opponent in 1.8 seconds until revival
  or respawn. Record the source life and copy the name and class. Clear hostile
  targets on completion. Render the stolen uniform for everyone, including
  first-person sleeves. Only allies with sight of a disguised teammate
  get the overhead mask from `team-tags.js`. Follow the observed team in first person.
  While the source remains down, swap its outfit for the bare body and
  cotton boxers on the same skeleton. Hide gear and release its contacts.
  Restore the regular meshes on revival or respawn.
  Preserve the true team for scoring, supplies and allied identification.
  A shot, offensive explosive, casualty or enemy scout reveal ends it. Require
  clear forward sight within 2.5 m in 3D for both automatic and manual reveals.
  Keep ordinary spotting at its existing range. Show the revealing side a red
  crossed-out mask for four seconds while the exposed scout is in sight.
  Other classes, footsteps and previous marks cannot expose a disguise.
  Bot fire discipline treats a stolen uniform like a friendly one, including
  at mounted guns. Keep actual projectile damage and friendly fire rules.
- Use the projected soft-ground point and clearance in `devices.js` for both
  engineers and the placement preview. Refuse hard paving and upper floors
  without spending charge. Use the same rule for bot detours.
- Only a completed scout binocular scan publishes an opposing mine. Smoke and
  broken sight reset progress. Local battle sense and pending scan outlines
  have no map symbol or flag. Use turquoise for allies and red for confirmed
  opponents. Bots avoid both and can clear known enemy devices.
  Restore cover, devices and navigation on a new match and between stopwatch legs.
  Use the nearest visible surface for impact wear. Keep six irregular dark patterns
  deterministic across graphics switches. Clip details to their own surviving
  pieces. Move marks with the gate and retire them on frame loss or depot opening.
  Keep at most 512 marks and update routes on a breach. Respect reduced motion for flashes, debris and shake.
  `shrapnel.js` traces short rays before a blast opens cover. Recheck
  the same first faces after the breach and cut at most six surviving cells
  via `chipAt`. Carry contacts on the blast event for flying splinters and
  supported scars. Do not generate extra projectile damage or rifle sounds.
  Keep bot-to-bot revivals off the radio. Share a 35-second cooldown for personal revivals.
  Gate contact calls in `match.js` per team and leg. Require 35 seconds between
  announcements and 12 seconds without another successful scan. Keep marks and
  points independent of speech. Discard busy-channel contact calls and captions.
- Transfer only new cuts per snapshot. Replay the local log after a quality change
  and reset it for a new leg or match. Keep physical cuts in sync with collisions,
  glass, printed surfaces and bot routes. A normal hit removes a 0.125 m cell.
  Group the strips of a falling facade in wall order across building boundaries.
  Release at most two pending facades per equipment step, oldest first. Start
  their fall clocks at release. Merge repeated shallow chip checks for up to
  150 ms while applying collision cuts and severed-support tests immediately.
  `glazing.js` cuts the ordinary pane apertures out of the facade. Route exposed
  brick, mortar, plaster and cracks around the entire frame before baking light. Use a light
  tint, grazing reflections and no depth writes in WebGL and WebGPU. Sight
  passes through clear glass between the bars. Share pasted lower lights
  and transoms between `indexWindows`, visibility and cuttable print faces.
  Physical contact stops at
  intact panes. A second glass hit or a blast catching even an edge opens the
  full pane across wall seams. Clear every light cell stamped by the pane.
  Keep walking clearance tied to the masonry cuts. Preserve the stepped masonry
  edge, adjacent windows, open lookouts and printed wall bays.
  Match crate break heights to the three physical cuts (kind 3). Ignite the
  rubble only on the fourth stage, even when one event exceeds all thresholds.
  Resolve each fuel drum once and keep the original owner through the chain.
  Paving cuts (kind 6) from mortar and launcher impacts lower the street by up to
  two voxel courses. Skip redundant strips inside an existing crater. Keep
  movement, rays and visible earth in sync without connecting to the tunnel
  route layer. Bots keep their partner while crossing a crater and choose
  another stopping point if the planned surface breaks. Use `onStreet` for
  their street decisions. Hill cuts (kind 13) follow the remaining surface.
  Strip turf or snow, then remove whole courses with their hidden column,
  light and edge detail. Widen the exit on repeat strikes. Limit excavation
  on the Frostpass tank grade to a shallow tread. Keep ray, footing, route
  and rendered course boundaries aligned through edit replay.
  Ladder cuts (kind 7) use
  negative IDs below -1 to remove only the tagged steel and lit grips.
- Prop fractures (kind 8) share one owner across collision sections and meshes.
  Resolve exposure before removing cover. Cut the struck side first, keep low
  wreckage solid until removed, ignite once and rebuild routes on a through-gap.
  Use bounded cosmetic trajectories for wood, metal, soil and stone fragments.
- Apply stepped horizontal holes to the same floor, roof and walkway solids
  used for footing and rays. Recheck supports after secondary cuts and
  cross-frame falls. Require a grounded chain of face contacts for trim
  and test the rotated vertical extent of every retained stone.
  Lose isolated fragments even when the remaining structure is stable. Measure
  the weakest support cross-sections and their distribution before a full failure.
  Remove unusable dismounts and keep piles clear of actors, tunnel entrances and objectives.
  Replay a structural cut (kind 4) across the affected solids and a settled pile
  (kind 5) as new solids in log order. A kind 4 cut with a frame index at
  offset 9 removes the upper storeys of that frame, including projecting
  trim. Preserve the floors and access below the break. Group ground cover
  by actual landing position. Events drive only sound, dust and motion.
  Whole-frame cuts (kind 9) retire all member solids, ladders, lights and map markers.
  Tag projected trim, room contents and ivy with their frame. Release a cable
  when cut or when either anchor falls. Both gate poses rely on the same pair
  of posts and beam. Losing the gate clears the crossing without advancing
  the mission. Keep the leaf hidden after the stage changes and replay.
  Only removed solid material contributes to crush damage. Sweep its descent
  against the current pose, respecting intervening floors and spawn protection.
  Apply environmental damage once per actor per fall, regardless of graphics
  tier, particle budget, reduced motion or spectator state.
  Tree cuts (kind 10) carry break time, direction, reach and pivot. Street
  dressing (kind 11) affects tagged trim only. Replay crown landing (kind 12)
  in cut order so only subsequent edits can affect settled branches.
  Retire unsupported observation points and stale paths. Check the surviving
  cover against a remembered sight line before a bot stays there.
- Damp relative limb motion and blend rotations at fixed physics steps,
  independent of display FPS. Emit fine outward droplets at the near
  surface of a confirmed melee hit.
- Tint only the local view for 0.3 seconds on damage. At 1–5 HP, use
  `heartbeat.js` for one quiet private heartbeat loop and a matching
  slow vignette. Reduced motion keeps a static tint. Follow the viewed
  soldier and clear the loop on healing, death, free flight or pause.
  Match pool height to the
  rendered pavement or storey and clear the pool when the casualty returns.
  Suppress droplets and flying masonry with reduced motion. Replay existing
  cuts without launching more fragments. Keep particle limits and randomness
  independent of match decisions.
- Keep facade fires on sealed decorative windows. Leave arches, upper window
  openings and breach centres clear. Trigger temporary fires from simulated breaks,
  wrecks and settled piles. Track the top of burning rubble and extinguish a fire
  when its support is lost. Bound fires to five, preserve their ages across tier changes and
  clear them on round reset. Window and debris flames damage both teams
  with distance, height and solid occlusion checks. Use only the strongest
  source per pulse. Steam and smoke never cause heat damage. Freeze flame
  and smoke motion and suppress embers and weather under reduced motion.
  `precipitation.js` keeps material in the two low bits of the local paving
  alpha channel and the highest remaining cover in the upper six. Update
  affected areas after cuts. Use this same mask for rain and both renderers.
  Keep weather seeds in world space. Cull whole streaks before the roof
  lookup and refresh the visible range on camera turns and zoom even at fixed time.
  Keep sheltered floors dry and wet soil rough with a faint grazing sheen.
  On Ultra, ripple only nearby exposed pools in rain. Stop the ripples
  under reduced motion. Share the classic WebGPU cloud profile between
  the sky and reflection misses.
  On classic Ultra, keep depth-based reflections on wet paving, flat roofs and water.
  Blend into world-space radiance and sky where the depth buffer has no reliable hit.
  The ray-traced level traces its mirror rays instead.
  Keep the two-metre cut lookup separate from the six-metre patch groups.
  Preserve per-box offsets in excavation batches. Restrict draws to the
  remaining index interval and pack surviving patches in exact-size buffers.
  On classic WebGPU High and Ultra, integrate depth-clipped smoke before tracing.
  Bound each plume by its projected ellipsoid. Only Auto may temporarily
  switch dense, slow smoke to quarter resolution. Share its texture between
  reflections and composition and restore half resolution after recovery.
  The ray-traced level keeps its smoke at full resolution. It lights the smoke after
  its rays and never feeds the smoke to them. Share the rising plume between
  light cells, ground shadows and camera samples in `gpu-smoke.js`. Keep the
  centre opaque and blend both density and scattering as blasts cool. Keep the
  shadow of a hot flame weaker than the shadow of the soot above it.
  Fade radial expansion as a blast cools. Let unequal billows shear downwind
  inside the existing bounds. Check the silhouette one and two seconds after
  impact and keep the dense core of grenade smoke intact.
  Combine screen hits with voxel traversal, nearby lights and reprojection.
  Invalidate history on cuts, quality and map changes, large jumps and resize.
  The ray-traced level differs: a cut only speeds up its radiance cache, and its
  history resets on map and quality changes, on resize and on eye moves beyond 2.5 m.
  Keep smoke visible inside a cloud and in all viewing directions on every tier.
- Fit window frames and lintels below the cornice on every block. Check multiple
  phases of forward, backward and prone falls including ground contact. Reserve
  separate centred playback for local shots and keep the shared volume control.
- Keep one positional engine loop through stops and repairs. Silence disabled
  vehicles, fade the motor on parking and stop it on mission changes.
- Show the selected site as live monochrome 1940s newsreel footage behind
  the briefing. Limit projection effects to the lobby and mission film on
  both backends. Reduced motion holds each camera and suppresses film weave.
  `store.js` remembers completed or skipped films per map for objective play
  (including campaign and stopwatch), survival and launcher-only play.
  Hold the worker at tick zero until the film ends. Replay from the menu
  without a running worker. Use German narration for German and English
  elsewhere. Localize the on-screen orders in every language.
  Keep the controls in colour. Use the actual roster for the
  `{players}` placeholder in every launcher briefing.
- Start the title after user activation. The menu music button controls only the
  theme. Keep one loop across selection changes and fade it out on deployment.
  Use the actual round winner for the orchestral ending, including in spectator
  mode. Team 0 gets Dawn, team 1 gets Iron, draws stay silent. Play the
  complete radio result first, including its carrier tail. Use the player's
  own side, the followed bot's side or the winning side in free flight.
  Invalidate queued decodes on scene changes.
- After changing `scripts/voxel-territory-physics.rs` or `scripts/voxel-territory-motion.rs`, regenerate the embedded
  module with `node scripts/build-voxel-territory-physics.mjs --compile-physics`.
  Normal builds check the source and module hashes without invoking Rust.
- Use `npm run build:voxel-territory` after source edits. Rebuild the desktop main
  bundle for shell routing, global disposal mapping and module loader changes only.
- After each tested game change, also update the existing public
  [Voxel Territory demo](https://voxel-territory.adept-apple-6213.chatgpt.site/)
  through Sites unless the user requests local-only work. Preserve its audience,
  language selector and credits. Include changes to the game stylesheet in
  `dist/menu.css` and desktop strings in `dist/translations.js` when applicable.
  Sync the verified game assets and refresh the
  content hashes in `dist/resources.js`, `dist/demo.js` and `dist/index.html`
  in that order. Verify publication and report the live status separately.

## Verification

- For shared rule or multiplayer changes, rebuild both packages with identical sources.
  Run the server repository tests for native parity, two browser sessions, movement,
  reconnect, chat isolation, historical cover and terrain reconstruction.
  In OpenGame, verify the embedded lobby on the public page. Test profile creation,
  recovery and team chat by click and Enter without popups or form navigation on
  a separate database. Check both WebTransport and WebSocket. Switch regions during
  a delayed or failed info request and verify the selected host on retry and reconnect.
- Run `npm run test:voxel-territory` and `node scripts/test-voxel-territory.mjs 100`.
  Check the Frostpass contact strips, single casualty event, preserved deadlines,
  audio priority and movement at a window and a tower, including support loss
  after the solver sleeps and a late first frame. Check visible joint travel,
  signed flexion, twist, ankle and neck limits, rest and revival on level ground and across shallow, deep and
  tunnel-capped craters. Compare 30, 60 and 144 Hz with late observation.
  The contact suite samples both track belts, detours around angled vehicles,
  falls onto parked vehicles, exits and loss of roof support on every map,
  converging actors, mill clearance before and after collapse, and actual
  glove positions on ascent, descent and dismount.
  The crawl suite checks route clearance, interruptions, revival, glove and
  knee contacts, and pose continuity from either side of a fall.
  Physics checks compare WebAssembly and JavaScript for both navigation
  layers, severed supports and constrained motion. Check intact maps, narrow
  voxel necks, canopy separation, rain through multiple decks, throw distances,
  cover, grounded impulses and unchanged casualty timers in the voxel tests.
  Exercise asymmetric loads,
  overloaded storeys, impact timing, trim replay, thin surfaces, hinge direction,
  occluded impulses, equipment, moving and resting bodies losing floors and
  pose consistency at 30 and 144 Hz. Chrome checks `wasm.view` and `wasm.simulation`.
  Check rapid strafing and turning together in the cathedral and compare
  the displayed eye with the worker heading after a synthetic cursor warp.
  Check crouch bindings, spray recovery, charge prompts, repair and escort
  resumption, health pickup, deployment and both render paths in the feedback suite.
  Compare local routing with a full rebuild after overlapping blasts.
  Check opposite WebGPU views of tinted panes, including a cut in a batch.
  Walk past the Hafenfeuer port office with Automatic and Ultra on both APIs.
  Check the wall stays lit when the lamp drops out of the four nearest to the eye,
  then shoot the bulb and switch quality. It must stay dark. The WebGPU browser
  test samples a wall at both distances and again after the lamp is removed.
  The rule checks cover hit zones, shared supplies, revival, both respawn delays,
  spawn protection expiry and cancellation on attack,
  class progression, mobility, vehicle repair, launcher-only inventory, scoring
  and format transitions. Check prop cut replay, fire, low cover, route changes,
  resting fragments and repeated ground hits in the presentation tests. Specialist tests
  cover slots, reloads, knife reach, mortar arcs, bot and player disguises,
  soft-ground placement across sites, flag avoidance, interrupted scans,
  team visibility, progressive destruction, automatic climbing,
  bot arrivals, two-way ladder exits including roof access, player and bot
  tunnel traversal in both directions, slab occlusion, fall damage, revival radio,
  wagon sight lines, blast occlusion, drum chains and staged crate damage.
  Perception checks cover range limits, hearing alone and in groups, quiet
  scouts, stale bearings, sight loss and joint escape before the first impact.
  Check cue range, single response, both actions, interrupted approaches
  and the crate hold with both intact and destroyed cover.
  Verify upper-floor escape and shelter below in the collapse suite.
  Check `node scripts/test-voxel-territory.mjs 1 16` for full-size rounds.
  Verify both roster sizes, reachable deployment, group handoff after a loss,
  a shared report without personal sight, clearance of obsolete goals and
  both rotating and removed gate marks. Teamplay checks exercise alternating
  moves, sight loss, a stationary prone guard and release on a new order.
  Check a street diversion and both directions in each tunnel through
  arrival and reacquisition from the far side.
  Verify that most shots in the long run
  have solid cover at the actor or one reachable step away.
  Presentation checks cover masonry clearance at every pane, tracking a moving
  casualty through treatment and release, shot levels under load, volumetric blasts, private outlines,
  flag geometry, yard entrances and support, room clearances, wall art against
  glazing, civilian placement, the cathedral crossing, belfry shaft and individual
  glass panel cuts, frame placement, flash alignment and lifetime,
  deferred and synchronous soot parity, partial texture copies and resets,
  debris contacts across frame rates, shared soot on prints, tunnel impact depths against rendered geometry,
  intact wall footings and street isolation, indirect colour, window removal, texture lifetime,
  partial and total collapse, both gate poses, attachments across tier changes,
  isolated floor islands, moving and sheltered actors, tree, crown and log replay,
  smoke dilution, post-impact rest and recovery timing, structural
  audio samples, launcher parallax, whole panes at fracture edges, off-centre blasts across
  a cracked window and its arch, indirect light removal, lost floors, crater depth,
  damaged exterior rungs and their surviving segments, reachable bot
  cover, rubble damage and edit replay,
  mesh subtraction, camera cycling, pose interpolation, planted feet, ramps,
  rapid reversals, stepping off ledges, mid-gesture revival from either side,
  shots at the posed pelvis, chest and neck during falls and crawls, visible flinches,
  hit voice range and rotation, medic levels, live radio movement and pointer recapture,
  turning during recovery, motionless dead actors, synchronized step sounds, district
  geometry, motion settings, fire lifetimes, climbing, falling, revival, removal of stains with their supporting floor,
  audio priority, automatic startup, pool placement, fragment lifetimes and effects across switches.
  Check clearance and loop continuity across all aerial paths and stationary
  shots under reduced motion. Check recovery after a rejected worker launch
  and film playback without an audio device. Check the first full film, replay, skipping,
  silent playback and return to the menu. Verify the default 16 per side and removal of
  the film treatment on deployment. Browser checks exercise roster switching,
  the last observer slot and scores for
  32 actors, independent checkpoint size, launcher-only play, knife and mortar selection,
  the graphics selector, a fuel blast and both sides of
  a smoke screen. Check map and radio orders on a fresh deployment before
  casualties can remove eligible bots. With `AURAGO_VT_BENCHMARK=1`, inspect both the
  standard sample and the separate frame rate inside smoke. Add `AURAGO_VT_WEBGPU=1`
  on hardware to check moving views of coincident and millimetre-spaced faces,
  cold Automatic and classic presets, RT4 opt-in and opt-out, volumes and live
  device-loss recovery. Check the backend again on
  standalone launch with `AURAGO_VT_PREVIEW=1`.
  Default software checks disable WebGPU to exercise WebGL 2.
  Check observer input isolation, free flight, both teams and save continuity.
  The survey also selects a live trio member from the paused observer map.
  At 100+ rounds per map the attack win fraction must be 35–65% on every map.
  Traverse the saddle and depot walk in both directions as player and bot.
  Check ladder loss, firing lanes, medic grouping and sight filtering.
  Check all four spur approaches, both flanks, prone sight lines, graded tank
  clearance, Frostpass interception, bot stops and repairs, gate opening, defusal,
  both tank explosions and leg reset. Verify the second Sandsturm and fourth
  Winterlinie tabs in Chrome. Check the closing camera, bottom card, ongoing
  movement and unchanged final snapshots. Verify automatic and manual mission
  changes, retained XP, observer isolation, single maps and the final mission.
  Include wound attachment and cleanup.
  Check adjacent rescues, handover, outfit changes and loss of support
  under stacked bodies, including late observers and reduced motion. Check
  free hands and feet over an edge, supported limbs and pinned gestures.
  Verify actual use of every weapon category across the self-play sample.
  Verify bot crossings in both underground districts during self-play.
  Inspect the 30 Hz reversal count and longest climb alongside the win rates.
- Run `go test ./internal/desktop -run TestBuiltinVoxelTerritoryApp` and
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopVoxelTerritory(Browser|ObserverWithoutPointerLockBrowser)$' -count=1`.
  The software browser smoke checks full-size quality selection before running
  interactions at 820×570 on Low. Halve the WebGL canvas dimensions and scale
  it back to the full viewport, leaving the HUD at native size. Start a fresh
  match after the smoke views so gameplay cannot advance past the input checks.
  Surveys, benchmarks and native pointer checks keep their full graphics settings.
  Set `AURAGO_VT_COMIC=1`, `AURAGO_VT_SMOOTHING=1` or both to check the
  selected effects in play, fixed RT4, device loss and on reopen. Compare
  helmet edges against snow, overhead wires, stars and lit windows at night,
  and shadow detail inside the tunnel at low and high resolutions.
  Use `AURAGO_VT_SURVEY=1` for screenshots under ignored `ui/reports/voxel-territory`,
  decoding all 507 audio files and checking voice start and cutoff on the respawn transition.
  Use `AURAGO_VT_AUDIO=1` to include the full decode checks in the compact browser run.
  Add `AURAGO_VT_FULL_THEME=1` to play through the complete title and loop boundary.
  See `documentation/voxel-territory.md` for optional hardware and pointer checks.

## Child DOX Index

None.
