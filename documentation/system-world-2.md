# System World 2

System World is a local Three.js city with seven fixed districts. The second
version adds three accessible annexes, a seven-stop tram, an optional drone tour,
discoveries, articulated residents, five hover-pack docks, time/weather controls
and a shared recorded system view. Exploration and decorative life never call an LLM.

## World and interaction

The agent control room, memory archive and mission depot occupy separate
waterfront plots south of the boulevard. Their exterior shells load with the city;
furnishings and lifts load within 32 metres. Sliding doors connect their real ground
floors to the street. Each lift opens left onto a six-metre-deep guarded gallery.
Collision uses ground solids and door apertures rather than
the enclosing bounds of an entire facade. The quay includes elevated walkways,
stairs and ramps. View selection, district selection, map and HTML information
remain available independently of 3D navigation.

The agent tower carries an open glass lift on its east face. It runs from the
podium to the sky deck, a crown terrace at 72 metres with a glass balustrade,
benches and four viewers; Explore also offers the sky deck as a destination. A
ride takes 15 seconds, a call brings an empty cab in 7 seconds, and an idle cab
makes an occasional trip while nobody is near. Viewers on the deck and on every
pavilion gallery zoom in (wheel or +/−), pan with drag or arrow keys and name the
district in the reticle with its live state, a key figure and its distance; E or
Escape steps back. Reduced motion skips the ride and zoom animations.

The living city adds six installations: a maintenance bay with an articulated
arm, parcel sorter, relay mast, kinetic fountain, glass garden and sheltered
charging/meeting point. Find them in the City life section of Explore. Use E
or the touch interaction button to meet a robot or start a local demonstration.
Robot panels show role and current activity; couriers, technicians and archivists
can guide you to an existing station, waiting when you fall behind. You retain
camera control and can end an encounter at any time.

Couriers collect visible parcels and deliver them, technicians visit equipment,
archivists exchange information, and five white robots patrol the district routes.
Reserved work positions and finite encounters prevent crowding. Directed wave
packets travel between partners, concentrate on receipt and receive a reply.
These sequences are labelled City life. They do not claim successful system work.
Only fresh existing action metadata may trigger genuine activity; replay, hidden
windows and stale events cannot queue later effect bursts.

All moving groups share swept collision checks and fixed 60 Hz simulation steps,
capped at six per rendered frame. The solver evaluates intentions together and
rechecks after actors stop. Trams brake on their rails, pedestrians clear the
tracks, and drones respect roof heights and each other. The visitor slides along
obstacles; tours and overview flights also use checked paths. Only the vehicle
currently carrying the visitor is exempted from their collision checks.

The 42-design expansion has 126 exported GLBs. New installations start at LOD2;
medium and fine detail load within 55 and 32 metres, subject to quality. Exported
workpoints, collider boxes and interaction markers remain invariant. Model files
stay below 40 MiB and the whole System World runtime below 80 MiB. Local
effects use reusable bounded pools. Reduced motion keeps a quiet state and
localized feedback; hiding and closing release encounters and pending effects.

`sysworld-layout.js` owns the street grid, plots, station platforms and surface
heights. The tram's bounded rounded circuit and its visible rails share the same
curve on those streets. Check the full swept vehicle footprint, not just its
centre. Quay and interior floors have distinct exposed heights; do not mask
coplanar overlays with draw order or depth-test exceptions. Upper-floor navigation
is limited to the actual gallery and a docked lift; the open atrium is not a floor.
On the sky deck it is the terrace ring and, with the cab docked, the lift bridge.

WASD/arrow keys move in focused street view; Space hops in a small arc onto the
walkable floor (not offered on rides, hover flights or under reduced motion);
E or the visible interaction button
opens a door, uses a lift, looks through a viewer, visits a discovery, boards a tram,
starts a drone tour or straps on a hover pack at a dock.
The exploration panel also offers explicit district/interior destinations. Tram
exit while moving requests the next stop; mode changes end a ride safely. The
drone tour can be stopped at any time. Seven optional discoveries persist locally.

Five hover-pack docks stand on open pavement (`hoverPads` in `sysworld-layout.js`:
the southern boulevard by the operations stop, the harbour promenade between the
pavilions, the west and east edges and the north side of the agent tower). E at a
dock straps the pack on: it lifts the visitor about 1.5 m, then WASD flies along the
camera heading (12 m/s; left Shift 26 m/s), Space climbs and C descends, to a 150 m
ceiling inside a 280 m square around the island. While flying, the movement pad also
shows climb and descend buttons (larger on touch screens). Flight uses the shared
collision world and slides along buildings. E glides down to the nearest walkable
street spot; Escape, mode changes, destinations and reduced motion land at once and
the pack returns to its own dock. Motion-reduced visitors are not offered a pack. A
glass readout shows altitude (m) and speed (km/h). The flight itself is pure
(`sysworld-hover.js`).

High quality permits five original white robots, nineteen new robots, six drones
and two trams. Low permits eight robots total, two drones and one tram. Residents
change articulated poses for walking, carrying, greeting, work and rest; authored
turn clips are included in the model catalog. Decorative life is independent of
telemetry. Cargo movements require fresh, observed mission state changes; initial
snapshots, replay and hidden/reduced-motion windows do not synthesize activity.

Residents and white robots share one collision world and one movement rule: nobody
jitters, paces or walks on the spot. A blocked resident steps aside only, never
backwards, stays on that side for 1.2 seconds and keeps its face on the goal; the
step has to open the street, otherwise the resident waits instead of circling its
obstacle. A blocked street robot waits 2.5 seconds before it turns around, so a
short blockage is driven through instead of turned back from. A standing robot
hovers quietly, because the walk bob follows the distance it actually covers.

Lighting follows browser-local time unless day, evening or night is selected.
Clear weather is the default; rain and fog are user choices and never signal a
system fault. Rain adjusts particles, fog, surface wetness, puddles and ambience.
Streets, pavements, walls, roofs and planting carry generated surface detail on
medium and higher quality; low quality neither shows nor downloads it. Window panes
light up individually towards night; the pattern is decorative, never telemetry.
A faint coastline frames the horizon, with distant settlement lights at night.

District labels give way to each other and to the panels: the selected, hovered
and alarming districts win, distant labels fade, and a label cut by the header
slides down its building. Hovering a building highlights its label and draws a
ground ring; the selection ring turns and pulses in the district's state colour.
A new selection opens a single expanding ripple in the district's state colour.
The four civic landmarks - the offshore tidal turbine, the kinetic plaza
monument, the street gateway and the elevated observation pod - keep their own
exported motion: the rotor turns, the monument's rings counter-turn around a
floating core, the gateway's light band travels along its lintel and the pod's
scanner sweeps the skyline. A fixed set of data motes travels along arcs
between the districts; the arcs are part of the city, never a reading of the
system, and they freeze with reduced motion.
Loading shows real download progress, and the city fades in with a short opening
glide; street entries dip through a brief fade. The tour shows a lower third per
station. In street mode a compass in the header shows the heading and the
district ahead. Photo mode (camera button or H; H or Esc leaves it) hides the
interface and saves the rendered frame as a PNG. Reduced motion skips the glide,
the fades and the caption animation.

The map is a plan of the island (streets, tram loop, pavilions and district
blocks in their state colours) with the last camera position; it works without
WebGL. On narrow windows the district rail becomes an icon column with a search
drawer, and details open as a bottom sheet beside it.

On narrow windows the control bar wraps its rows, so the HUD measures that bar and
publishes its height as `--sw-bar-h`. Every panel above it (inspector, plan, tour,
message, street help) and the rail take their offset from that height instead of a
fixed guess. The email export in that bar is the shared envelope button, so it
does not add a text label, and the bar never slides under the inspector.

Sound is initially off and requires a gesture. Ambience, effects and tower speech
have separate gains. Local Web Audio synthesis supplies spatial machine/water/rain
sources and bounded footsteps, door, lift and tram effects; interiors attenuate and
filter the mix. Focus loss, map view, minimize, Spaces, hiding and disposal suspend
or release audio. The existing tower voice and memory excerpt safeguards remain
authoritative; excerpts are drawn only on canvases, never added to diagnostics or
recorded history.

The city itself answers in two layers. The soundscape keeps its sub drone, chord pad
and air bed and adds harbour water near the quay, a low population murmur and a
weighted event table that changes with time of day and weather: gulls and pigeons by
day, crickets and the harbour horn at night, rain drips in rain, a civic bell, distant
construction and evening sirens. Every event comes from a fixed city anchor or from a
ring around the place the view rests on, so the stereo pan matches the direction it
arrives from. The residents answer for themselves: a changed animation clip starts a
quiet action sound (servo settle, parcel rustle, tool tap, greeting chirp) and the
footstep cadence follows the distance a resident actually walks. The sound layer
listens from the street you stand on, or from the district the overview is centred
on, so the residents are audible from above as a distant murmur instead of falling
silent. Both layers are bounded, synthesized without assets, and silent while the
city is muted, hidden, unfocused, in map mode or under reduced motion.

The robot layer has to be heard over the city bed: the bed mixes at a level of about
0.01, so a footfall that stays below that is swallowed by the drones and the murmur.
The whole robot layer therefore shares one gain above the bed, the distance and
height fall gently, and the level of the loudest sound is reported in the foley
statistics. A footfall next to the listener peaks clearly above the bed, a resident
at the far edge of the district only murmurs.

## Shared system view

The existing server metrics worker records once per ten seconds regardless of
the number of windows. Existing SSE events feed a typed reducer; no second OS
measurement loop is created. Slower inventory/budget/memory/graph facts refresh
once per minute. The browser shares a subscription set across open windows.

Metrics distinguish unavailable from measured zero. Network rates derive from
monotonic counter differences; counter reset, missing sample and long gaps are
unknown. Temperatures appear only when a valid sensor reports one. Configured
integration flags do not imply a connected service. Provider/model information is
the effective configured route; the app does not infer an unreported failover or
cache hit. Missing cache values remain unknown. Panels identify source and age.

Read endpoints under `/api/desktop/system-world/` require Desktop admin permission,
an enabled Virtual Desktop and `Cache-Control: no-store`:

| Endpoint | Result |
| --- | --- |
| `snapshot` | Current typed entities, metrics and allowed actions |
| `snapshot?at=<epoch-ms>` | Recorded state or an explicit missing-sample response |
| `entity?id=<id>` | One entity from the same authorized model |
| `history` | Last 24 hours of minute aggregates, including sample counts |
| `events?since=<epoch-ms>&after=<id>` | At most 200 typed state changes per page |
| `actions` (POST) | Validated target/action request using existing service handlers |
| `voice` (POST) | One transient spoken phrase per request, with the same effective TTS selection as chat |
| `memory-artifacts` | A small random batch of short memory excerpts for the hologram above the memory archive |

The model retains at most 1,000 entities and 1,000 pending deltas. Container/mission
inventories keep bounded details with complete total counts. The existing search
can inspect larger live inventories; graph neighborhoods remain limited to 300
loaded nodes while showing the real total separately. District positions never
depend on inventory size.

The Desktop SQLite database stores minute metric aggregates, five-minute recovery
checkpoints and at most 50,000 state changes for 24 hours. Missing samples, restart
gaps and dropped event prefixes invalidate dependent replay instead of presenting
an invented state. Pause/replay disables system actions immediately, including
while a historical request is pending. History stores only explicit fields:
public identifiers, scrubbed short labels, states, timestamps and numeric values.
It does not store conversation content, reasoning, tool arguments/results, secrets
or memory excerpts. The current live state is not substituted for missing history.

## Terminal actions

Only existing mission start/cancel, container start/stop/restart and daemon
start/stop operations are accepted. Each request contains `entity`, `action`, a
unique `request_id`, and `confirmed`. Stop, cancel and restart require confirmation
of the concrete target. Existing Docker, mission, daemon, authentication and
read-only gates remain authoritative; the endpoint does not add execution rights.

The client locks before opening confirmation. The server serializes execution and
retains at most 1,024 request receipts for five minutes; same-ID retries return the
same receipt and mismatched reuse is rejected. Docker acknowledgement is completed;
asynchronous operations are only accepted until a fresh matching state arrives.
After 60 seconds without confirmation, the UI asks the user to check the existing
management app rather than claiming success. Rejected actions remain failures.

## Assets and lifecycle

`assets/system-world/build_expansion.py` and its saved Blender scene produce 42
designs and 126 GLBs under `ui/3d/system-world/v2/`. All LODs preserve stable pivot
names and real articulated clips; the residents and the hover-pack dock also keep one
material list per part at every LOD, so LODs swap by mesh name. Manifests include
navigation, sizes and hashes. Robot motion envelopes are sampled across every exported
clip and are narrower than before, while raised arms keep the same safe clearance as
walking residents. Original new content is MIT; the white robot retains its existing
provenance. The polish round adds the emissive `quay-lantern` (six along the waterfront),
a dusk-only lantern hum, a faint warm lamp flicker and a dim idle glow on the spire core.

One decorative quadruped walks a closed waterfront loop. Its source is the pinned
BSD-3-Clause Boston Dynamics Spot from MuJoCo Menagerie (`assets/system-world/spot-source.json`,
copyright 2021 Clearpath Robotics Inc.); the 9.5 MB float32 source is never shipped.
`scripts/build-system-world-spot.mjs` verifies its SHA-256 and emits a 291 KB
meshopt/quantized GLB that keeps all 13 named joints and both materials. The decoder
is bundled with the isolated Three.js renderer, and the verbatim licence travels with
the payload and in `licences/texts/`. A failed load only hides the companion. It is
scenery: no traffic, telemetry or foley voice, and reduced motion freezes it.

All System World runtime files together must remain below 80 MiB; the model files
must remain below 40 MiB. Interior furnishings and alternate LODs load on demand. Static
repetition is instanced, model clones share geometry/materials, mixers are owned
per actor, and all animation uses the existing render loop. Disposal cancels loads
and releases mixers, textures, GPU resources, listeners, timers and audio. A lost
WebGL context falls back to the HTML map. Reduced motion freezes decorative travel
and disables camera tours while retaining the information and terminal interfaces.
The **Motion** selector under **Explore the city** defaults to the system
preference (OS reduced motion or disabled Desktop animations). Choose **Lively**
to animate this city independently, or **Still** to pause it. This browser-local
choice persists under `aurago.desktop.sysworld.motion`; it never changes global
accessibility or Desktop settings. The closed exploration heading also shows
when city life is paused.

## Verification

Run from the repository root with the pinned Go toolchain and existing Node
dependencies. Browser fixtures use real Chrome rendering/input and deterministic
service responses; the API tests separately exercise the actual service handlers.

```powershell
python assets/system-world/check_assets.py
python assets/system-world/build_textures.py --check
node scripts/test-system-world.mjs
node scripts/test-system-world-surfaces.mjs
node scripts/test-system-world-expansion.mjs
node scripts/test-system-world-traffic.mjs
node scripts/test-system-world-living.mjs
node scripts/test-system-world-jitter.mjs
node scripts/test-system-world-layout.mjs
node scripts/test-system-world-hover.mjs
node scripts/test-system-world-voice.mjs
node scripts/test-system-world-foley.mjs
node scripts/test-system-world-companion.mjs
node scripts/build-system-world.js --check
node scripts/build-system-world-spot.mjs --check
node scripts/build-ui-bundles.js --check
go test ./internal/systemworld ./internal/server ./internal/tools -run 'Test(History|SystemWorld|DashboardOverview|GetSystemMetrics|DaemonSupervisor|HandleMissionRun|HandleMissionCancel)' -count=1
go test ./ui -run 'TestDesktopSys[Ww]orld|TestDesktop.*Lifecycle|TestDesktopFruityTheme' -count=1
```

Set `SYSTEM_WORLD_SIM_SECONDS=3600` for the full shared-traffic endurance run of
`test-system-world-living.mjs`. It checks every actor for overlap throughout the
hour and verifies that trams resume after the visitor clears the tracks.

For browser acceptance set `AURAGO_RUN_BROWSER_SMOKE=1` and
`AURAGO_SYSTEM_WORLD_MATRIX=1`, then run:

```powershell
go test ./ui -run '^TestDesktopAuroraBrowser$' -count=1 -timeout=8m
```

Run separately with exactly one additional flag for each extended scenario:

| Flag | Coverage |
| --- | --- |
| none | 1080p, 1366x768, touch, Standard/Fruity themes, audio, reduced motion, Spaces, context loss |
| `AURAGO_SYSTEM_WORLD_EXPANSION=1` | Actual walking through three interiors, doors/lift, sky deck viewer and tower lift, all seven tram stops, drone, weather and a hover-pack flight |
| `AURAGO_SYSTEM_WORLD_STRESS=1` | 1,000 containers, 10,000-node source with bounded loading, confirmed/deduplicated action, replay, repeated lifecycle, frame timings |
| `AURAGO_SYSTEM_WORLD_MODELS=1` | Every exported LOD and clip rendered from the GLBs in Chrome |
| `AURAGO_SYSTEM_WORLD_LIVING=1` | Six close-up installations, local greeting/guide, touch and reduced motion |
| `AURAGO_SYSTEM_WORLD_MOTION=1` | System-motion defaults, explicit resume/pause of all actor groups, persistence and visible touch status |

Build the review fixture with `node scripts/build-system-world-review.mjs` before
the model check. Screenshots, hardware/frame reports and the visual acceptance
record belong in ignored `reports/`, not in shipped resources. The 60 FPS high /
30 FPS low targets are measured goals, not guarantees for all integrated GPUs.
Do not infer production integration success from fixture data alone.

Finish by packaging resources and building with the exact generated flags as in
[web-assets.md](web-assets.md), then run the matching binary with `--check-assets`.
No deployment or push is implied by a local build or commit.
